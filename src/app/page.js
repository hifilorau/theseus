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
  const [mode, setMode] = useState("discussion");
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

  // New layout state
  const [claudePanelCollapsed, setClaudePanelCollapsed] = useState(false);
  const [gptPanelCollapsed, setGptPanelCollapsed] = useState(false);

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
      if (file.size > 20 * 1024 * 1024) {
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
      if (file.size > 10 * 1024 * 1024) {
        alert(`${file.name} is too large. Please select CSV files under 10MB.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const csvContent = e.target.result;
        const lines = csvContent.split('\n');
        const preview = lines.slice(0, 6).join('\n');

        const newCSV = {
          id: Date.now() + Math.random(),
          file: file,
          name: file.name,
          content: csvContent,
          preview: preview,
          size: file.size,
          rows: lines.length - 1,
          columns: lines[0] ? lines[0].split(',').length : 0
        };
        setSelectedCSVs(prev => [...prev, newCSV]);
      };
      reader.readAsText(file);
    });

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
      if (mode === "discussion") {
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
      }
    } catch (error) {
      console.error("Error:", error);
      setCurrentStatus("❌ Error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 relative">
      {/* Header */}
      <div className="bg-black/20 backdrop-blur-sm border-b border-white/10">
        <div className="max-w-full px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">Theseus</h1>
            <p className="text-purple-200">AI Analysis Workspace</p>
          </div>
          <div className="flex items-center space-x-4">
            {/* Panel Toggle Controls */}
            <button
              onClick={() => setClaudePanelCollapsed(!claudePanelCollapsed)}
              className={`px-3 py-2 rounded-lg text-sm transition-all ${
                claudePanelCollapsed
                  ? 'bg-purple-600/50 text-purple-200 hover:bg-purple-600'
                  : 'bg-purple-600 text-white hover:bg-purple-700'
              }`}
            >
              🔵 Claude {claudePanelCollapsed ? '(Hidden)' : ''}
            </button>
            <button
              onClick={() => setGptPanelCollapsed(!gptPanelCollapsed)}
              className={`px-3 py-2 rounded-lg text-sm transition-all ${
                gptPanelCollapsed
                  ? 'bg-yellow-600/50 text-yellow-200 hover:bg-yellow-600'
                  : 'bg-yellow-600 text-white hover:bg-yellow-700'
              }`}
            >
              🟡 GPT-4 {gptPanelCollapsed ? '(Hidden)' : ''}
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace (Background Layer) */}
      <div className="h-[calc(100vh-120px)] grid grid-cols-3 gap-6 p-6">
        {/* Left Section - Input & Sources */}
        <div className="bg-slate-800/20 backdrop-blur-sm rounded-lg border border-white/10 p-6 overflow-y-auto">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center">
            <span className="w-3 h-3 bg-blue-400 rounded-full mr-2"></span>
            Input & Sources
          </h2>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Mode Toggle */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">Analysis Mode</label>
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

            {/* Main Prompt */}
            <div>
              <label htmlFor="prompt" className="block text-sm font-medium text-gray-300 mb-2">
                What do you need help with?
              </label>
              <textarea
                id="prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full p-3 bg-black/30 border border-white/20 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-400 text-white placeholder-gray-400"
                rows={4}
                placeholder="Describe your analysis request, question, or problem..."
              />
            </div>

            {/* File Uploads */}
            <div className="space-y-4">
              {/* Images */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  📷 Images
                </label>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full p-3 border-2 border-dashed border-white/20 rounded-lg text-gray-400 hover:border-purple-400 hover:text-purple-300 transition-colors"
                >
                  Drop images or click to upload
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                {selectedImages.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {selectedImages.map((image) => (
                      <div key={image.id} className="relative group">
                        <img
                          src={image.dataUrl}
                          alt={image.name}
                          className="w-full h-20 object-cover rounded border border-white/20"
                        />
                        <button
                          onClick={() => removeImage(image.id)}
                          className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-5 h-5 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* CSVs */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  📊 Data Files
                </label>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="w-full p-3 border-2 border-dashed border-white/20 rounded-lg text-gray-400 hover:border-blue-400 hover:text-blue-300 transition-colors"
                >
                  Drop CSV files or click to upload
                </button>
                <input
                  ref={csvInputRef}
                  type="file"
                  multiple
                  accept=".csv,text/csv"
                  onChange={handleCSVUpload}
                  className="hidden"
                />
                {selectedCSVs.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {selectedCSVs.map((csv) => (
                      <div key={csv.id} className="bg-gray-800/50 p-3 rounded border border-white/20 group">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-sm font-medium text-gray-200">{csv.name}</div>
                            <div className="text-xs text-gray-400">
                              {csv.rows} rows × {csv.columns} cols ({formatFileSize(csv.size)})
                            </div>
                          </div>
                          <button
                            onClick={() => removeCSV(csv.id)}
                            className="bg-red-500 text-white rounded-full w-5 h-5 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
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

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white px-6 py-3 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {loading ? "Analyzing..." : "Start Analysis"}
            </button>

            {/* Status */}
            {loading && currentStatus && (
              <div className="mt-4 p-3 bg-blue-900/30 border border-blue-400/20 rounded-lg">
                <div className="text-sm text-blue-200 font-medium">
                  {currentStatus}
                </div>
              </div>
            )}
          </form>
        </div>

        {/* Center Section - Synthesis & Chat */}
        <div className="bg-slate-800/20 backdrop-blur-sm rounded-lg border border-white/10 p-6 flex flex-col">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center">
            <span className="w-3 h-3 bg-purple-400 rounded-full mr-2"></span>
            Analysis & Chat
          </h2>

          {/* Synthesis */}
          {responses && (
            <div className="mb-6">
              <div className="bg-gradient-to-r from-blue-900/30 to-purple-900/30 p-4 rounded-lg border border-white/20">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg font-semibold text-white">✨ Synthesis</h3>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => exportResults('markdown')}
                      className="px-2 py-1 bg-purple-600/50 hover:bg-purple-600 text-white text-xs rounded"
                    >
                      📄 MD
                    </button>
                    <button
                      onClick={() => exportResults('json')}
                      className="px-2 py-1 bg-blue-600/50 hover:bg-blue-600 text-white text-xs rounded"
                    >
                      📊 JSON
                    </button>
                  </div>
                </div>
                <div className="max-h-40 overflow-y-auto">
                  <MarkdownContent content={responses.synthesis} />
                </div>
              </div>
            </div>
          )}

          {/* Chat Section */}
          {conversationComplete && (
            <div className="flex-1 flex flex-col min-h-0">
              <h4 className="text-sm font-semibold text-white mb-3">💬 Refine & Follow-up</h4>

              <div className="flex-1 bg-black/20 rounded-lg p-4 overflow-y-auto space-y-3 min-h-0">
                {chatMessages.length === 0 ? (
                  <div className="text-center text-gray-400 py-8">
                    <p className="text-sm">Ask for refinements, different formats, or follow-up analysis</p>
                  </div>
                ) : (
                  chatMessages.map((message) => (
                    <div
                      key={message.id}
                      className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-xs px-3 py-2 rounded-lg text-sm ${
                          message.role === 'user'
                            ? 'bg-purple-600 text-white'
                            : 'bg-gray-700 text-gray-200'
                        }`}
                      >
                        {message.role === 'user' ? (
                          <p>{message.content}</p>
                        ) : (
                          <MarkdownContent content={message.content} />
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleChatSubmit} className="mt-4 flex space-x-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask for refinements..."
                  className="flex-1 p-2 bg-black/30 border border-white/20 rounded text-white placeholder-gray-400 text-sm"
                  disabled={isChatting}
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isChatting}
                  className="bg-purple-600 text-white px-4 py-2 rounded text-sm hover:bg-purple-700 disabled:opacity-50"
                >
                  Send
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right Section - Artifacts & Outputs */}
        <div className="bg-slate-800/20 backdrop-blur-sm rounded-lg border border-white/10 p-6">
          <h2 className="text-xl font-semibold text-white mb-4 flex items-center">
            <span className="w-3 h-3 bg-green-400 rounded-full mr-2"></span>
            Artifacts & Outputs
          </h2>

          <div className="text-center text-gray-400 py-8">
            <p className="text-sm">Charts, models, and generated artifacts will appear here</p>
            <div className="mt-4 space-y-2 text-xs">
              <div className="bg-gray-800/30 p-3 rounded border border-dashed border-gray-600">
                📊 Data Visualizations
              </div>
              <div className="bg-gray-800/30 p-3 rounded border border-dashed border-gray-600">
                🔬 Analysis Models
              </div>
              <div className="bg-gray-800/30 p-3 rounded border border-dashed border-gray-600">
                📈 Interactive Charts
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Analyst Panels */}
      {/* Claude Panel */}
      <div className={`fixed top-24 left-6 w-80 h-[calc(100vh-200px)] bg-purple-900/95 backdrop-blur-sm border border-purple-400/30 rounded-lg shadow-2xl transition-all duration-300 z-20 ${
        claudePanelCollapsed ? '-translate-x-full opacity-0' : 'translate-x-0 opacity-100'
      }`}>
        <div className="bg-purple-800/50 p-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-white flex items-center">
              <span className="w-3 h-3 bg-purple-400 rounded-full mr-2"></span>
              🔵 Claude
            </h3>
            <p className="text-purple-200 text-sm">Creative • Nuanced • Philosophical</p>
          </div>
          <button
            onClick={() => setClaudePanelCollapsed(true)}
            className="text-purple-200 hover:text-white transition-colors"
          >
            ×
          </button>
        </div>
        <div className="flex-1 p-4 overflow-y-auto space-y-4 h-[calc(100%-80px)]">
          {discussionMessages.filter(msg => msg.agent === "Claude").map((msg, idx) => (
            <div key={idx} className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20">
              <div className="text-xs text-purple-300 mb-2">Round {msg.round}</div>
              <MarkdownContent content={msg.content} />
            </div>
          ))}

          {streamingContent["Claude-current"] && (
            <div className="bg-purple-800/30 p-4 rounded-lg border border-purple-400/20 opacity-80">
              <div className="text-xs text-purple-300 mb-2 animate-pulse">typing...</div>
              <MarkdownContent content={streamingContent["Claude-current"]} />
            </div>
          )}
        </div>
      </div>

      {/* GPT-4 Panel */}
      <div className={`fixed top-24 right-6 w-80 h-[calc(100vh-200px)] bg-yellow-900/95 backdrop-blur-sm border border-yellow-400/30 rounded-lg shadow-2xl transition-all duration-300 z-20 ${
        gptPanelCollapsed ? 'translate-x-full opacity-0' : 'translate-x-0 opacity-100'
      }`}>
        <div className="bg-yellow-800/50 p-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-white flex items-center">
              <span className="w-3 h-3 bg-yellow-400 rounded-full mr-2"></span>
              🟡 GPT-4
            </h3>
            <p className="text-yellow-200 text-sm">Structured • Analytical • Systematic</p>
          </div>
          <button
            onClick={() => setGptPanelCollapsed(true)}
            className="text-yellow-200 hover:text-white transition-colors"
          >
            ×
          </button>
        </div>
        <div className="flex-1 p-4 overflow-y-auto space-y-4 h-[calc(100%-80px)]">
          {discussionMessages.filter(msg => msg.agent === "GPT-4").map((msg, idx) => (
            <div key={idx} className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20">
              <div className="text-xs text-yellow-300 mb-2">Round {msg.round}</div>
              <MarkdownContent content={msg.content} />
            </div>
          ))}

          {streamingContent["GPT-4-current"] && (
            <div className="bg-yellow-800/30 p-4 rounded-lg border border-yellow-400/20 opacity-80">
              <div className="text-xs text-yellow-300 mb-2 animate-pulse">typing...</div>
              <MarkdownContent content={streamingContent["GPT-4-current"]} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}