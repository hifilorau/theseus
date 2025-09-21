"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const MarkdownContent = ({ content }) => (
  <div className="prose prose-sm max-w-none text-gray-700">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => <h1 className="text-xl font-bold mb-2">{children}</h1>,
        h2: ({ children }) => <h2 className="text-lg font-semibold mb-2">{children}</h2>,
        h3: ({ children }) => <h3 className="text-md font-medium mb-1">{children}</h3>,
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
        ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
        li: ({ children }) => <li className="text-gray-700">{children}</li>,
        code: ({ inline, children }) =>
          inline ? (
            <code className="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono">{children}</code>
          ) : (
            <pre className="bg-gray-100 p-3 rounded overflow-x-auto mb-2">
              <code className="text-sm font-mono">{children}</code>
            </pre>
          ),
        blockquote: ({ children }) => (
          <blockquote className="border-l-4 border-gray-300 pl-4 italic mb-2">{children}</blockquote>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  </div>
);

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [responses, setResponses] = useState(null);
  const [mode, setMode] = useState("simple"); // "simple", "orchestrated", or "discussion"
  const [conversationLog, setConversationLog] = useState([]);
  const [currentStatus, setCurrentStatus] = useState("");
  const [streamingEvents, setStreamingEvents] = useState([]);
  const eventsContainerRef = useRef(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [isChatting, setIsChatting] = useState(false);
  const [conversationComplete, setConversationComplete] = useState(false);
  const [selectedImages, setSelectedImages] = useState([]);
  const fileInputRef = useRef(null);
  const [discussionMessages, setDiscussionMessages] = useState([]);
  const [streamingContent, setStreamingContent] = useState({});

  // Auto-scroll to latest event
  useEffect(() => {
    if (eventsContainerRef.current && streamingEvents.length > 0) {
      eventsContainerRef.current.scrollTop = eventsContainerRef.current.scrollHeight;
    }
  }, [streamingEvents]);

  // Image handling functions
  const handleImageUpload = (event) => {
    const files = Array.from(event.target.files);
    const imageFiles = files.filter(file => file.type.startsWith('image/'));

    if (imageFiles.length === 0) return;

    imageFiles.forEach(file => {
      if (file.size > 20 * 1024 * 1024) { // 20MB limit
        alert(`${file.name} is too large. Please select images under 20MB.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const newImage = {
          id: Date.now() + Math.random(),
          file: file,
          name: file.name,
          dataUrl: e.target.result,
          size: file.size
        };
        setSelectedImages(prev => [...prev, newImage]);
      };
      reader.readAsDataURL(file);
    });

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeImage = (imageId) => {
    setSelectedImages(prev => prev.filter(img => img.id !== imageId));
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    setConversationLog([]);
    setCurrentStatus("");
    setStreamingEvents([]);
    setChatMessages([]);
    setConversationComplete(false);
    setDiscussionMessages([]);
    setStreamingContent({});
    // Note: Keep selectedImages for the API calls

    try {
      if (mode === "simple") {
        // Prepare images for API
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1], // Remove data:image/jpeg;base64, prefix
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        const response = await fetch("/api/dual-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData }),
        });

        const data = await response.json();
        setResponses(data);
        setConversationComplete(true);
      } else if (mode === "discussion") {
        // Discussion mode with streaming
        // Prepare images for API
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1], // Remove data:image/jpeg;base64, prefix
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        const response = await fetch("/api/discussion-stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData }),
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        try {
          while (true) {
            const { done, value } = await reader.read();

            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\n');

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                try {
                  const eventData = JSON.parse(line.slice(6));

                  if (eventData.type === 'status') {
                    setCurrentStatus(eventData.message);
                    setStreamingEvents(prev => [...prev, {
                      id: Date.now() + Math.random(),
                      type: 'status',
                      message: eventData.message,
                      timestamp: new Date()
                    }]);
                  } else if (eventData.type === 'streaming_chunk') {
                    const messageKey = `${eventData.agent}-current`;
                    setStreamingContent(prev => ({
                      ...prev,
                      [messageKey]: eventData.accumulated
                    }));
                  } else if (eventData.type === 'discussion_message') {
                    // Clear streaming content for this agent when full message arrives
                    const messageKey = `${eventData.agent}-current`;
                    setStreamingContent(prev => {
                      const newContent = { ...prev };
                      delete newContent[messageKey];
                      return newContent;
                    });

                    setDiscussionMessages(prev => [...prev, eventData]);
                    setStreamingEvents(prev => [...prev, {
                      id: Date.now() + Math.random(),
                      type: 'discussion_message',
                      ...eventData,
                      timestamp: new Date()
                    }]);
                  } else if (eventData.type === 'complete') {
                    setResponses({
                      synthesis: eventData.synthesis,
                      discussion: eventData.discussion
                    });
                    setCurrentStatus("✅ Discussion Complete!");
                    setConversationComplete(true);
                  } else if (eventData.type === 'error') {
                    console.error("Discussion error:", eventData);
                    setCurrentStatus("❌ Error occurred");
                  }
                } catch (parseError) {
                  console.error("Failed to parse discussion event data:", parseError);
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      } else {
        // Orchestrated mode with streaming
        // Prepare images for API
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1], // Remove data:image/jpeg;base64, prefix
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        const response = await fetch("/api/theseus-stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData }),
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        try {
          while (true) {
            const { done, value } = await reader.read();

            if (done) break;

            const chunk = decoder.decode(value);
            const lines = chunk.split('\n');

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                try {
                  const eventData = JSON.parse(line.slice(6));

                  if (eventData.type === 'status') {
                    setCurrentStatus(eventData.message);
                    setStreamingEvents(prev => [...prev, {
                      id: Date.now() + Math.random(),
                      type: 'status',
                      message: eventData.message,
                      timestamp: new Date()
                    }]);
                  } else if (eventData.type === 'prompt') {
                    setStreamingEvents(prev => [...prev, {
                      id: Date.now() + Math.random(),
                      type: 'prompt',
                      agent: eventData.agent,
                      focus: eventData.focus,
                      prompt: eventData.prompt,
                      timestamp: new Date()
                    }]);
                  } else if (eventData.type === 'response') {
                    setConversationLog(prev => [...prev, eventData]);
                    setStreamingEvents(prev => [...prev, {
                      id: Date.now() + Math.random(),
                      type: 'response',
                      agent: eventData.agent,
                      response: eventData.response,
                      timestamp: new Date()
                    }]);
                  } else if (eventData.type === 'complete') {
                    setResponses({
                      synthesis: eventData.synthesis,
                      confidence: eventData.confidence,
                      reasoning: eventData.reasoning
                    });
                    setCurrentStatus("✅ Complete!");
                    setConversationComplete(true);
                  } else if (eventData.type === 'error') {
                    console.error("Stream error:", eventData);
                    setCurrentStatus("❌ Error occurred");
                  }
                } catch (parseError) {
                  console.error("Failed to parse event data:", parseError);
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      }
    } catch (error) {
      console.error("Error:", error);
      setCurrentStatus("❌ Error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleChatSubmit = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatting) return;

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: chatInput,
      timestamp: new Date()
    };

    setChatMessages(prev => [...prev, userMessage]);
    setChatInput("");
    setIsChatting(true);

    try {
      const response = await fetch("/api/conversation-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: chatInput,
          conversationHistory: conversationLog,
          previousSynthesis: responses?.synthesis || "",
          mode: mode
        }),
      });

      const data = await response.json();

      const assistantMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: data.response,
        type: data.type,
        revisions: data.revisions || [],
        reasoning: data.reasoning || "",
        timestamp: new Date()
      };

      setChatMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error("Chat error:", error);
      const errorMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: "Sorry, I encountered an error. Please try again.",
        timestamp: new Date()
      };
      setChatMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsChatting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      {/* Header */}
      <div className="bg-black/20 backdrop-blur-sm border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <h1 className="text-3xl font-bold text-white">Theseus</h1>
          <p className="text-purple-200">Orchestrating AI Minds</p>
        </div>
      </div>

      {/* Three-Panel Layout */}
      <div className="h-[calc(100vh-120px)] flex">
        {/* Left Panel - Claude */}
        <div className="w-1/3 bg-purple-900/30 backdrop-blur-sm border-r border-white/10 flex flex-col">
          <div className="bg-purple-800/50 p-4 border-b border-white/10">
            <h2 className="text-lg font-semibold text-white flex items-center">
              <span className="w-3 h-3 bg-purple-400 rounded-full mr-2"></span>
              🔵 Claude
            </h2>
            <p className="text-purple-200 text-sm">Creative • Nuanced • Philosophical</p>
          </div>
          <div className="flex-1 p-4 overflow-y-auto">
            {/* Claude's responses will go here */}
            <div className="space-y-4 text-white">
              {discussionMessages.filter(msg => msg.agent === "Claude").map((msg, idx) => (
                <div key={idx} className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20">
                  <div className="text-xs text-purple-300 mb-2">Round {msg.round}</div>
                  <MarkdownContent content={msg.content} />
                </div>
              ))}

              {/* Streaming content for Claude */}
              {streamingContent["Claude-current"] && (
                <div className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20 opacity-80">
                  <div className="text-xs text-purple-300 mb-2 animate-pulse">typing...</div>
                  <MarkdownContent content={streamingContent["Claude-current"]} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center Panel - User Controls */}
        <div className="w-1/3 bg-slate-800/30 backdrop-blur-sm flex flex-col">
          {/* Top Half - Controls */}
          <div className="h-1/2 p-4 border-b border-white/10 overflow-y-auto">
            <div className="space-y-4">
        {/* Input Section */}
        <div className="mb-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Mode Toggle */}
              <div className="flex items-center space-x-4 mb-4">
                <span className="text-sm font-medium text-gray-300">Mode:</span>
                <div className="flex bg-black/30 rounded-lg p-1 border border-white/20">
                  <button
                    type="button"
                    onClick={() => setMode("simple")}
                    className={`px-3 py-2 rounded-md text-sm font-medium transition-all ${
                      mode === "simple"
                        ? "bg-blue-600 text-white shadow-lg"
                        : "text-gray-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    Simple
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("orchestrated")}
                    className={`px-3 py-2 rounded-md text-sm font-medium transition-all ${
                      mode === "orchestrated"
                        ? "bg-blue-600 text-white shadow-lg"
                        : "text-gray-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    Orchestrated
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("discussion")}
                    className={`px-3 py-2 rounded-md text-sm font-medium transition-all ${
                      mode === "discussion"
                        ? "bg-purple-600 text-white shadow-lg"
                        : "text-gray-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    💬 Discussion
                  </button>
                </div>
              </div>

            {/* Mode Descriptions */}
              <div className="mb-4 text-sm text-gray-400">
                {mode === "simple" && (
                  <p className="bg-blue-900/30 p-3 rounded-lg border border-blue-400/20">🔄 Side-by-side analysis from Claude and GPT-4 with synthesis</p>
                )}
                {mode === "orchestrated" && (
                  <p className="bg-blue-900/30 p-3 rounded-lg border border-blue-400/20">🧠 Theseus manages targeted collaboration between AIs</p>
                )}
                {mode === "discussion" && (
                  <p className="bg-purple-900/30 p-3 rounded-lg border border-purple-400/20">💬 Claude and GPT-4 have a real conversation about your content</p>
                )}
              </div>

              <div>
                <label htmlFor="prompt" className="block text-sm font-medium text-gray-300 mb-2">
                  Describe what you need help with
                </label>
                <textarea
                  id="prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full p-3 bg-black/30 border border-white/20 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-400 text-white placeholder-gray-400"
                  rows={4}
                  placeholder="e.g., Help me plan a marketing campaign for eco-friendly coffee, or analyze this image..."
                />
              </div>

            {/* Image Upload Section */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                📷 Add Images (optional)
              </label>
              <div className="space-y-3">
                {/* Upload Button */}
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                    Add Images
                  </button>
                  <span className="text-xs text-gray-500">
                    PNG, JPEG, WEBP, GIF (max 20MB each)
                  </span>
                </div>

                {/* Hidden File Input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />

                {/* Image Previews */}
                {selectedImages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {selectedImages.map((image) => (
                      <div key={image.id} className="relative group">
                        <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden border">
                          <img
                            src={image.dataUrl}
                            alt={image.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeImage(image.id)}
                          className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          ×
                        </button>
                        <div className="mt-1 text-xs text-gray-500 truncate">
                          {image.name}
                        </div>
                        <div className="text-xs text-gray-400">
                          {formatFileSize(image.size)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className={`text-white px-6 py-2 rounded-lg disabled:bg-gray-400 disabled:cursor-not-allowed ${
                mode === "discussion"
                  ? "bg-purple-600 hover:bg-purple-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {loading
                ? (mode === "orchestrated" ? "Orchestrating AI Conversation..."
                   : mode === "discussion" ? "Starting AI Discussion..."
                   : "Getting AI Collaboration...")
                : (mode === "orchestrated" ? "Start AI Conversation"
                   : mode === "discussion" ? "Start AI Discussion"
                   : "Get AI Collaboration")
              }
            </button>
          </form>
        </div>

        {/* Results Section */}
        {(loading || responses) && (
          <div className="space-y-6">
            {/* Orchestrated Mode: Real-time Conversation Timeline */}
            {mode === "orchestrated" && (
              <div className="bg-white rounded-lg shadow-sm border">
                <div className="bg-gray-50 p-4 border-b">
                  <h3 className="font-semibold text-gray-800 flex items-center">
                    <span className="w-3 h-3 bg-blue-500 rounded-full mr-2"></span>
                    🧠 Theseus Orchestrated Conversation
                  </h3>
                  {loading && currentStatus && (
                    <div className="mt-2 text-sm text-blue-600 font-medium">
                      {currentStatus}
                    </div>
                  )}
                </div>
                <div ref={eventsContainerRef} className="p-4 space-y-4 max-h-96 overflow-y-auto">
                  {/* Real-time streaming events */}
                  {streamingEvents.map((event) => (
                    <div key={event.id} className="animate-fade-in">
                      {event.type === 'status' && (
                        <div className="text-blue-600 font-medium py-1">
                          {event.message}
                        </div>
                      )}

                      {event.type === 'prompt' && (
                        <div className="border-l-4 border-blue-200 pl-4 bg-blue-50 p-3 rounded">
                          <div className="flex items-center mb-2">
                            <span className={`w-2 h-2 rounded-full mr-2 ${
                              event.agent === "Claude" ? "bg-purple-500" : "bg-green-500"
                            }`}></span>
                            <span className="font-medium text-gray-700">
                              {event.agent === "Claude" ? "🔵" : "🟡"} Asking {event.agent} ({event.focus})
                            </span>
                          </div>
                          <p className="text-sm text-gray-600 italic">{event.prompt}</p>
                        </div>
                      )}

                      {event.type === 'response' && (
                        <div className="border-l-4 border-gray-200 pl-4 bg-gray-50 p-3 rounded">
                          <div className="flex items-center mb-2">
                            <span className={`w-2 h-2 rounded-full mr-2 ${
                              event.agent === "Claude" ? "bg-purple-500" : "bg-green-500"
                            }`}></span>
                            <span className="font-medium text-gray-700">
                              {event.agent === "Claude" ? "🔵" : "🟡"} {event.agent} responds:
                            </span>
                          </div>
                          <MarkdownContent content={event.response} />
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Final synthesis */}
                  {!loading && responses && (
                    <div className="mt-6 pt-4 border-t animate-fade-in">
                      <div className="bg-blue-50 p-4 rounded-lg">
                        <h4 className="font-semibold text-blue-800 mb-2">✅ Final Synthesis</h4>
                        <MarkdownContent content={responses.synthesis} />
                        {responses.confidence && (
                          <div className="mt-3 text-sm text-gray-600">
                            <p><strong>Confidence:</strong> {Math.round(responses.confidence * 100)}%</p>
                            <p><strong>Reasoning:</strong> {responses.reasoning}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Loading indicator for initial state */}
                  {loading && streamingEvents.length === 0 && (
                    <div className="text-center py-8">
                      <div className="animate-pulse">
                        <div className="h-4 bg-gray-200 rounded w-3/4 mx-auto mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/2 mx-auto"></div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Discussion Mode: Conversational Timeline */}
            {mode === "discussion" && (
              <div className="bg-white rounded-lg shadow-sm border">
                <div className="bg-purple-50 p-4 border-b">
                  <h3 className="font-semibold text-purple-800 flex items-center">
                    <span className="w-3 h-3 bg-purple-500 rounded-full mr-2"></span>
                    💬 AI Discussion
                  </h3>
                  {loading && currentStatus && (
                    <div className="mt-2 text-sm text-purple-600 font-medium">
                      {currentStatus}
                    </div>
                  )}
                </div>
                <div ref={eventsContainerRef} className="p-4 space-y-4 max-h-96 overflow-y-auto">
                  {/* Real-time discussion events */}
                  {streamingEvents.map((event) => (
                    <div key={event.id} className="animate-fade-in">
                      {event.type === 'status' && (
                        <div className="text-purple-600 font-medium py-1">
                          {event.message}
                        </div>
                      )}

                      {event.type === 'discussion_message' && (
                        <div className={`flex ${event.agent === "Claude" ? "justify-start" : "justify-end"} mb-4`}>
                          <div className={`max-w-3xl ${
                            event.agent === "Claude"
                              ? "bg-purple-50 border-l-4 border-purple-400"
                              : "bg-yellow-50 border-r-4 border-yellow-400"
                          } p-4 rounded-lg`}>
                            <div className="flex items-center mb-2">
                              <span className={`w-3 h-3 rounded-full mr-2 ${
                                event.agent === "Claude" ? "bg-purple-500" : "bg-yellow-500"
                              }`}></span>
                              <span className="font-semibold text-gray-800">
                                {event.agent === "Claude" ? "🔵 Claude" : "🟡 GPT-4"}
                              </span>
                              <span className="ml-2 text-xs text-gray-500">
                                Round {event.round}
                              </span>
                            </div>
                            <MarkdownContent content={event.content} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Streaming content for agents currently typing */}
                  {Object.entries(streamingContent).map(([key, content]) => {
                    const agent = key.split('-')[0];
                    return (
                      <div key={key} className={`flex ${agent === "Claude" ? "justify-start" : "justify-end"} mb-4 animate-fade-in`}>
                        <div className={`max-w-3xl ${
                          agent === "Claude"
                            ? "bg-purple-50 border-l-4 border-purple-400"
                            : "bg-yellow-50 border-r-4 border-yellow-400"
                        } p-4 rounded-lg opacity-80`}>
                          <div className="flex items-center mb-2">
                            <span className={`w-3 h-3 rounded-full mr-2 ${
                              agent === "Claude" ? "bg-purple-500" : "bg-yellow-500"
                            }`}></span>
                            <span className="font-semibold text-gray-800">
                              {agent === "Claude" ? "🔵 Claude" : "🟡 GPT-4"}
                            </span>
                            <span className="ml-2 text-xs text-gray-500 animate-pulse">
                              typing...
                            </span>
                          </div>
                          <MarkdownContent content={content} />
                        </div>
                      </div>
                    );
                  })}

                  {/* Final synthesis */}
                  {!loading && responses && responses.synthesis && (
                    <div className="mt-6 pt-4 border-t animate-fade-in">
                      <div className="bg-purple-50 p-4 rounded-lg border-l-4 border-purple-400">
                        <h4 className="font-semibold text-purple-800 mb-2">✨ Discussion Synthesis</h4>
                        <MarkdownContent content={responses.synthesis} />
                      </div>
                    </div>
                  )}

                  {/* Loading indicator for initial state */}
                  {loading && streamingEvents.length === 0 && (
                    <div className="text-center py-8">
                      <div className="animate-pulse">
                        <div className="h-4 bg-gray-200 rounded w-3/4 mx-auto mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/2 mx-auto"></div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Simple Mode: 3-Column Layout */}
            {mode === "simple" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Claude Response */}
                <div className="bg-white rounded-lg shadow-sm border">
                  <div className="bg-purple-50 p-4 border-b">
                    <h3 className="font-semibold text-purple-800 flex items-center">
                      <span className="w-3 h-3 bg-purple-500 rounded-full mr-2"></span>
                      Claude (Creative/Nuanced)
                    </h3>
                  </div>
                  <div className="p-4">
                    {loading ? (
                      <div className="animate-pulse">
                        <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-5/6"></div>
                      </div>
                    ) : (
                      <MarkdownContent content={responses?.claude || "No response yet"} />
                    )}
                  </div>
                </div>

                {/* GPT-4 Response */}
                <div className="bg-white rounded-lg shadow-sm border">
                  <div className="bg-green-50 p-4 border-b">
                    <h3 className="font-semibold text-green-800 flex items-center">
                      <span className="w-3 h-3 bg-green-500 rounded-full mr-2"></span>
                      GPT-4 (Structured/Analytical)
                    </h3>
                  </div>
                  <div className="p-4">
                    {loading ? (
                      <div className="animate-pulse">
                        <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-5/6"></div>
                      </div>
                    ) : (
                      <MarkdownContent content={responses?.gpt4 || "No response yet"} />
                    )}
                  </div>
                </div>

                {/* Synthesis */}
                <div className="bg-white rounded-lg shadow-sm border">
                  <div className="bg-blue-50 p-4 border-b">
                    <h3 className="font-semibold text-blue-800 flex items-center">
                      <span className="w-3 h-3 bg-blue-500 rounded-full mr-2"></span>
                      Synthesis
                    </h3>
                  </div>
                  <div className="p-4">
                    {loading ? (
                      <div className="animate-pulse">
                        <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
                        <div className="h-4 bg-gray-200 rounded w-5/6"></div>
                      </div>
                    ) : (
                      <MarkdownContent content={responses?.synthesis || "No synthesis yet"} />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Post-Conversation Chat */}
            {conversationComplete && (
              <div className="bg-white rounded-lg shadow-sm border">
                <div className="bg-green-50 p-4 border-b">
                  <h3 className="font-semibold text-green-800 flex items-center">
                    <span className="w-3 h-3 bg-green-500 rounded-full mr-2"></span>
                    💬 Continue the Conversation
                  </h3>
                  <p className="text-sm text-green-700 mt-1">
                    Ask for clarifications, revisions, or explore the topic further
                  </p>
                </div>

                {/* Chat Messages */}
                <div className="p-4 max-h-64 overflow-y-auto space-y-3">
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-gray-500 py-4">
                      <p>Start a conversation! You can ask for:</p>
                      <ul className="text-sm mt-2 space-y-1">
                        <li>• Clarifications or more details</li>
                        <li>• Revisions to specific parts</li>
                        <li>• Alternative approaches</li>
                        <li>• Follow-up questions</li>
                      </ul>
                    </div>
                  ) : (
                    chatMessages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                            message.role === 'user'
                              ? 'bg-blue-500 text-white'
                              : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {message.role === 'user' ? (
                            <p className="whitespace-pre-wrap">{message.content}</p>
                          ) : (
                            <>
                              <MarkdownContent content={message.content} />
                              {message.revisions && message.revisions.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-gray-200">
                                  <p className="text-xs font-semibold text-gray-600 mb-1">
                                    AI Collaborations:
                                  </p>
                                  {message.revisions.map((rev, idx) => (
                                    <div key={idx} className="text-xs text-gray-600 mb-1">
                                      <span className="font-medium">{rev.agent}:</span> {rev.focus}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}

                  {isChatting && (
                    <div className="flex justify-start">
                      <div className="bg-gray-100 px-4 py-2 rounded-lg">
                        <div className="flex space-x-1">
                          <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse"></div>
                          <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{animationDelay: '0.2s'}}></div>
                          <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{animationDelay: '0.4s'}}></div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Input */}
                <div className="border-t p-4">
                  <form onSubmit={handleChatSubmit} className="flex space-x-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask for clarifications, revisions, or explore further..."
                      className="flex-1 p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                      disabled={isChatting}
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || isChatting}
                      className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
                    >
                      {isChatting ? "..." : "Send"}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
