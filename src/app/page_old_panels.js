"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const MarkdownContent = ({ content }) => (
  <div className="prose prose-sm max-w-none text-gray-200">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => <h1 className="text-xl font-bold mb-2 text-white">{children}</h1>,
        h2: ({ children }) => <h2 className="text-lg font-semibold mb-2 text-white">{children}</h2>,
        h3: ({ children }) => <h3 className="text-md font-medium mb-1 text-white">{children}</h3>,
        p: ({ children }) => <p className="mb-2 last:mb-0 text-gray-200">{children}</p>,
        ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
        li: ({ children }) => <li className="text-gray-200">{children}</li>,
        code: ({ inline, children }) =>
          inline ? (
            <code className="bg-gray-800 px-1 py-0.5 rounded text-sm font-mono text-gray-200">{children}</code>
          ) : (
            <pre className="bg-gray-800 p-3 rounded overflow-x-auto mb-2">
              <code className="text-sm font-mono text-gray-200">{children}</code>
            </pre>
          ),
        blockquote: ({ children }) => (
          <blockquote className="border-l-4 border-gray-500 pl-4 italic mb-2 text-gray-300">{children}</blockquote>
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
  const [mode, setMode] = useState("discussion"); // "simple", "orchestrated", or "discussion"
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
  const [selectedCSVs, setSelectedCSVs] = useState([]);
  const csvInputRef = useRef(null);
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

  // CSV handling functions
  const handleCSVUpload = (event) => {
    const files = Array.from(event.target.files);
    const csvFiles = files.filter(file =>
      file.type === 'text/csv' || file.name.toLowerCase().endsWith('.csv')
    );

    if (csvFiles.length === 0) return;

    csvFiles.forEach(file => {
      if (file.size > 10 * 1024 * 1024) { // 10MB limit for CSV
        alert(`${file.name} is too large. Please select CSV files under 10MB.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const csvContent = e.target.result;
        const lines = csvContent.split('\n');
        const preview = lines.slice(0, 6).join('\n'); // First 5 rows + header

        const newCSV = {
          id: Date.now() + Math.random(),
          file: file,
          name: file.name,
          content: csvContent,
          preview: preview,
          size: file.size,
          rows: lines.length - 1, // Minus header
          columns: lines[0] ? lines[0].split(',').length : 0
        };
        setSelectedCSVs(prev => [...prev, newCSV]);
      };
      reader.readAsText(file);
    });

    // Reset file input
    if (csvInputRef.current) {
      csvInputRef.current.value = '';
    }
  };

  const removeCSV = (csvId) => {
    setSelectedCSVs(prev => prev.filter(csv => csv.id !== csvId));
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Export functionality
  const exportResults = (format) => {
    if (!responses) return;

    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    let content, filename, mimeType;

    if (format === 'markdown') {
      content = generateMarkdownExport();
      filename = `theseus-discussion-${timestamp}.md`;
      mimeType = 'text/markdown';
    } else if (format === 'json') {
      content = JSON.stringify({
        timestamp: new Date().toISOString(),
        mode: mode,
        originalPrompt: prompt,
        discussion: discussionMessages,
        synthesis: responses.synthesis,
        confidence: responses.confidence,
        reasoning: responses.reasoning,
        csvData: selectedCSVs.map(csv => ({
          name: csv.name,
          rows: csv.rows,
          columns: csv.columns
        }))
      }, null, 2);
      filename = `theseus-discussion-${timestamp}.json`;
      mimeType = 'application/json';
    } else if (format === 'csv' && selectedCSVs.length > 0) {
      content = generateCSVAnalysisExport();
      filename = `theseus-analysis-${timestamp}.csv`;
      mimeType = 'text/csv';
    }

    // Create and download file
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const generateMarkdownExport = () => {
    let markdown = `# Theseus AI Discussion\n\n`;
    markdown += `**Generated:** ${new Date().toLocaleString()}\n`;
    markdown += `**Mode:** ${mode.charAt(0).toUpperCase() + mode.slice(1)}\n\n`;
    markdown += `## Original Request\n\n${prompt}\n\n`;

    if (selectedCSVs.length > 0) {
      markdown += `## Data Files\n\n`;
      selectedCSVs.forEach(csv => {
        markdown += `- **${csv.name}** (${csv.rows} rows × ${csv.columns} columns)\n`;
      });
      markdown += `\n`;
    }

    markdown += `## Discussion\n\n`;
    discussionMessages.forEach(msg => {
      markdown += `### Round ${msg.round} - ${msg.agent}\n\n`;
      markdown += `${msg.content}\n\n`;
    });

    markdown += `## Synthesis\n\n`;
    markdown += `${responses.synthesis}\n\n`;

    if (responses.confidence) {
      markdown += `**Confidence:** ${Math.round(responses.confidence * 100)}%\n\n`;
      markdown += `**Reasoning:** ${responses.reasoning}\n\n`;
    }

    return markdown;
  };

  const generateCSVAnalysisExport = () => {
    let csv = "Round,Agent,KeyPoint,Insight\n";

    discussionMessages.forEach(msg => {
      // Extract key insights (simplified - could be enhanced with AI)
      const lines = msg.content.split('\n').filter(line => line.trim());
      const keyPoint = lines[0]?.substring(0, 100) || '';
      const insight = lines.slice(1).join(' ').substring(0, 200) || '';

      csv += `${msg.round},"${msg.agent}","${keyPoint.replace(/"/g, '""')}","${insight.replace(/"/g, '""')}"\n`;
    });

    return csv;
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
          conversationHistory: mode === "discussion" ? discussionMessages : conversationLog,
          previousSynthesis: responses?.synthesis || "",
          mode: mode,
          fullDiscussion: mode === "discussion" ? discussionMessages : null,
          originalPrompt: prompt,
          csvData: selectedCSVs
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

    try {
      if (mode === "simple") {
        // Prepare images for API
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1], // Remove data:image/jpeg;base64, prefix
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        // Prepare CSV data for API
        const csvData = selectedCSVs.map(csv => ({
          name: csv.name,
          content: csv.content,
          preview: csv.preview,
          rows: csv.rows,
          columns: csv.columns
        }));

        const response = await fetch("/api/dual-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData, csvs: csvData }),
        });

        const data = await response.json();
        setResponses(data);
        setConversationComplete(true);
      } else if (mode === "discussion") {
        // Discussion mode with streaming
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1],
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        const csvData = selectedCSVs.map(csv => ({
          name: csv.name,
          content: csv.content,
          preview: csv.preview,
          rows: csv.rows,
          columns: csv.columns
        }));

        const response = await fetch("/api/discussion-stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData, csvs: csvData }),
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
        const imageData = selectedImages.map(img => ({
          data: img.dataUrl.split(',')[1],
          mimeType: img.file.type,
          dataUrl: img.dataUrl
        }));

        const csvData = selectedCSVs.map(csv => ({
          name: csv.name,
          content: csv.content,
          preview: csv.preview,
          rows: csv.rows,
          columns: csv.columns
        }));

        const response = await fetch("/api/theseus-stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, images: imageData, csvs: csvData }),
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      {/* Header */}
      <div className="bg-black/20 backdrop-blur-sm border-b border-white/10">
        <div className="max-w-full px-6 py-4">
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
          <div className="flex-1 p-4 overflow-y-auto space-y-4">
            {/* Claude's responses */}
            {discussionMessages.filter(msg => msg.agent === "Claude").map((msg, idx) => (
              <div key={idx} className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20 animate-fade-in">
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

            {/* Simple mode Claude response */}
            {mode === "simple" && responses?.claude && (
              <div className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20">
                <MarkdownContent content={responses.claude} />
              </div>
            )}

            {/* Orchestrated mode Claude responses */}
            {mode === "orchestrated" && conversationLog.filter(entry => entry.agent === "Claude").map((entry, idx) => (
              <div key={idx} className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20">
                <div className="text-xs text-purple-300 mb-2">{entry.focus}</div>
                <MarkdownContent content={entry.response} />
              </div>
            ))}
          </div>
        </div>

        {/* Center Panel - User Controls */}
        <div className="w-1/3 bg-slate-800/30 backdrop-blur-sm flex flex-col">
          {/* Top Section - Controls (Fixed Height) */}
          <div className="flex-shrink-0 p-4 border-b border-white/10 max-h-96 overflow-y-auto">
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
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  📷 Add Images (optional)
                </label>
                <div className="space-y-3">
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center px-4 py-2 border border-white/20 rounded-lg text-sm font-medium text-gray-300 bg-black/30 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                      </svg>
                      Add Images
                    </button>
                    <span className="text-xs text-gray-400">
                      PNG, JPEG, WEBP, GIF (max 20MB each)
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />

                  {selectedImages.length > 0 && (
                    <div className="grid grid-cols-2 gap-3">
                      {selectedImages.map((image) => (
                        <div key={image.id} className="relative group">
                          <div className="aspect-square bg-gray-800 rounded-lg overflow-hidden border border-white/20">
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
                          <div className="mt-1 text-xs text-gray-400 truncate">
                            {image.name}
                          </div>
                          <div className="text-xs text-gray-500">
                            {formatFileSize(image.size)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* CSV Upload Section */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  📊 Upload CSV Data (optional)
                </label>
                <div className="space-y-3">
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => csvInputRef.current?.click()}
                      className="inline-flex items-center px-4 py-2 border border-white/20 rounded-lg text-sm font-medium text-gray-300 bg-black/30 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Add CSV Files
                    </button>
                    <span className="text-xs text-gray-400">
                      CSV files (max 10MB each)
                    </span>
                  </div>

                  <input
                    ref={csvInputRef}
                    type="file"
                    multiple
                    accept=".csv,text/csv"
                    onChange={handleCSVUpload}
                    className="hidden"
                  />

                  {selectedCSVs.length > 0 && (
                    <div className="space-y-3">
                      {selectedCSVs.map((csv) => (
                        <div key={csv.id} className="relative group bg-gray-800/50 p-3 rounded-lg border border-white/20">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center space-x-2 mb-2">
                                <span className="text-sm font-medium text-gray-200">{csv.name}</span>
                                <span className="text-xs text-gray-400">
                                  {csv.rows} rows × {csv.columns} cols
                                </span>
                                <span className="text-xs text-gray-500">
                                  {formatFileSize(csv.size)}
                                </span>
                              </div>
                              <div className="bg-gray-900/50 p-2 rounded text-xs font-mono text-gray-300 overflow-x-auto">
                                <pre>{csv.preview}</pre>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCSV(csv.id)}
                              className="ml-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              ×
                            </button>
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
                className={`w-full text-white px-6 py-3 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all ${
                  mode === "discussion"
                    ? "bg-purple-600 hover:bg-purple-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {loading
                  ? (mode === "orchestrated" ? "Orchestrating..."
                     : mode === "discussion" ? "Starting Discussion..."
                     : "Processing...")
                  : (mode === "orchestrated" ? "Start Orchestration"
                     : mode === "discussion" ? "Start Discussion"
                     : "Analyze")
                }
              </button>
            </form>

            {/* Status */}
            {loading && currentStatus && (
              <div className="mt-4 p-3 bg-blue-900/30 border border-blue-400/20 rounded-lg">
                <div className="text-sm text-blue-200 font-medium">
                  {currentStatus}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Section - Results & Chat (Flexible Height) */}
          <div className="flex-1 flex flex-col min-h-0">
            {/* Synthesis Section (Collapsible) */}
            {responses && (
              <div className="flex-shrink-0 p-4 border-b border-white/10">
                <div className="bg-gradient-to-r from-blue-900/30 to-purple-900/30 p-4 rounded-lg border border-white/20">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-semibold text-white flex items-center">
                      <span className="w-3 h-3 bg-gradient-to-r from-blue-400 to-purple-400 rounded-full mr-2"></span>
                      ✨ Synthesis
                    </h3>
                    {/* Export Buttons */}
                    <div className="flex space-x-2">
                      <button
                        onClick={() => exportResults('markdown')}
                        className="px-3 py-1 bg-purple-600/50 hover:bg-purple-600 text-white text-xs rounded border border-purple-400/30"
                        title="Export as Markdown"
                      >
                        📄 MD
                      </button>
                      <button
                        onClick={() => exportResults('json')}
                        className="px-3 py-1 bg-blue-600/50 hover:bg-blue-600 text-white text-xs rounded border border-blue-400/30"
                        title="Export as JSON"
                      >
                        📊 JSON
                      </button>
                      {selectedCSVs.length > 0 && (
                        <button
                          onClick={() => exportResults('csv')}
                          className="px-3 py-1 bg-green-600/50 hover:bg-green-600 text-white text-xs rounded border border-green-400/30"
                          title="Export analysis as CSV"
                        >
                          📈 CSV
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-32 overflow-y-auto">
                    <MarkdownContent content={responses.synthesis} />
                  </div>
                  {responses.confidence && (
                    <div className="mt-3 text-sm text-gray-400">
                      <p><strong>Confidence:</strong> {Math.round(responses.confidence * 100)}%</p>
                      <p><strong>Reasoning:</strong> {responses.reasoning}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Post-Discussion Chat */}
            {conversationComplete && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-shrink-0 p-4 border-b border-white/10">
                  <h4 className="text-sm font-semibold text-white flex items-center">
                    <span className="w-2 h-2 bg-green-400 rounded-full mr-2"></span>
                    💬 Refine & Follow-up
                  </h4>
                  <p className="text-xs text-gray-400 mt-1">
                    Ask for refinements, different outputs, or follow-up analysis
                  </p>
                </div>

                {/* Chat Messages (Scrollable) */}
                <div className="flex-1 p-3 overflow-y-auto space-y-3 min-h-0">
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-gray-500 py-4">
                      <p className="text-xs">Ask for:</p>
                      <ul className="text-xs mt-2 space-y-1">
                        <li>• Different analysis formats</li>
                        <li>• Data visualizations</li>
                        <li>• Specific insights</li>
                        <li>• Alternative conclusions</li>
                      </ul>
                    </div>
                  ) : (
                    chatMessages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-xs px-3 py-2 rounded-lg text-xs ${
                            message.role === 'user'
                              ? 'bg-purple-600 text-white'
                              : 'bg-gray-700 text-gray-200'
                          }`}
                        >
                          {message.role === 'user' ? (
                            <p className="whitespace-pre-wrap">{message.content}</p>
                          ) : (
                            <MarkdownContent content={message.content} />
                          )}
                        </div>
                      </div>
                    ))
                  )}

                  {isChatting && (
                    <div className="flex justify-start">
                      <div className="bg-gray-700 px-3 py-2 rounded-lg">
                        <div className="flex space-x-1">
                          <div className="w-1 h-1 bg-gray-400 rounded-full animate-pulse"></div>
                          <div className="w-1 h-1 bg-gray-400 rounded-full animate-pulse" style={{animationDelay: '0.2s'}}></div>
                          <div className="w-1 h-1 bg-gray-400 rounded-full animate-pulse" style={{animationDelay: '0.4s'}}></div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Input (Fixed at Bottom) */}
                <div className="flex-shrink-0 p-3 border-t border-white/10">
                  <form onSubmit={handleChatSubmit} className="flex space-x-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask for refinements, exports, or follow-up analysis..."
                      className="flex-1 p-2 bg-black/30 border border-white/20 rounded text-white placeholder-gray-400 text-xs focus:ring-1 focus:ring-purple-500"
                      disabled={isChatting}
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || isChatting}
                      className="bg-purple-600 text-white px-3 py-2 rounded text-xs hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isChatting ? "..." : "Send"}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel - GPT-4 */}
        <div className="w-1/3 bg-yellow-900/30 backdrop-blur-sm border-l border-white/10 flex flex-col">
          <div className="bg-yellow-800/50 p-4 border-b border-white/10">
            <h2 className="text-lg font-semibold text-white flex items-center">
              <span className="w-3 h-3 bg-yellow-400 rounded-full mr-2"></span>
              🟡 GPT-4
            </h2>
            <p className="text-yellow-200 text-sm">Structured • Analytical • Systematic</p>
          </div>
          <div className="flex-1 p-4 overflow-y-auto space-y-4">
            {/* GPT-4's responses */}
            {discussionMessages.filter(msg => msg.agent === "GPT-4").map((msg, idx) => (
              <div key={idx} className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20 animate-fade-in">
                <div className="text-xs text-yellow-300 mb-2">Round {msg.round}</div>
                <MarkdownContent content={msg.content} />
              </div>
            ))}

            {/* Streaming content for GPT-4 */}
            {streamingContent["GPT-4-current"] && (
              <div className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20 opacity-80">
                <div className="text-xs text-yellow-300 mb-2 animate-pulse">typing...</div>
                <MarkdownContent content={streamingContent["GPT-4-current"]} />
              </div>
            )}

            {/* Simple mode GPT-4 response */}
            {mode === "simple" && responses?.gpt4 && (
              <div className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20">
                <MarkdownContent content={responses.gpt4} />
              </div>
            )}

            {/* Orchestrated mode GPT-4 responses */}
            {mode === "orchestrated" && conversationLog.filter(entry => entry.agent === "GPT-4").map((entry, idx) => (
              <div key={idx} className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20">
                <div className="text-xs text-yellow-300 mb-2">{entry.focus}</div>
                <MarkdownContent content={entry.response} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}