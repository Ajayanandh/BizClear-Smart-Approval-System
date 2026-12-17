import React, { useState, useRef, useEffect } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { useNotification } from '../../context/NotificationContext';
import { aiService } from '../../services/aiService';
import apiClient from '../../api/api';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  Bot, User, Send, Sparkles, Trash2, Copy, Check,
  Brain, AlertTriangle, ChevronRight, Shield,
} from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  'What should I do next for my compliance requirements?',
  'Which approvals are blocking my progress?',
  'What compliance risks need my immediate attention?',
  'What regulatory changes may affect my business?',
  'If I add a boiler, what new approvals would I need?',
  'What documents are required for Factory Licence?',
  'Explain the environmental consent requirements for my industry.',
  'What are my upcoming compliance payment deadlines?',
];

function ContextBadge({ count, label }) {
  if (!count) return null;
  return (
    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E6F2F2] text-[#006B68] font-semibold">
      {count} {label}
    </span>
  );
}

function MessageBubble({ msg, copiedId, onCopy }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-8 h-8 rounded-lg bg-[#006B68] text-white flex items-center justify-center shrink-0 shadow-sm">
          <Brain className="w-4 h-4" />
        </div>
      )}

      <div className={`max-w-2xl rounded-xl p-3.5 text-xs leading-relaxed space-y-2 ${
        isUser
          ? 'bg-[#004F4D] text-white'
          : msg.isError
          ? 'bg-[#FCEEEE] text-[#C93D3D] border border-[#F8CDCD]'
          : 'bg-[#F8FAF9] text-[#172126] border border-[#E2E8E7]'
      }`}>
        <p className="whitespace-pre-wrap">{msg.text}</p>

        {/* Context loaded indicator */}
        {msg.contextLoaded && (
          <div className="flex flex-wrap gap-1 pt-1 border-t border-current/10">
            <span className="text-[10px] text-[#66757A]">Context:</span>
            <ContextBadge count={msg.contextLoaded.approvals} label="approvals" />
            <ContextBadge count={msg.contextLoaded.risks} label="risks" />
            <ContextBadge count={msg.contextLoaded.regulatory_changes} label="changes" />
            <ContextBadge count={msg.contextLoaded.dues} label="dues" />
            <ContextBadge count={msg.contextLoaded.rag_evidence} label="sources" />
          </div>
        )}

        {msg.disclaimer && (
          <p className="text-[10px] text-[#66757A] italic border-t border-current/10 pt-1">{msg.disclaimer}</p>
        )}

        <div className="flex items-center justify-between gap-4 pt-1 text-[10px] opacity-75">
          <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          {!isUser && !msg.isError && (
            <button
              type="button"
              onClick={() => onCopy(msg.id, msg.text)}
              className="hover:underline flex items-center gap-1 cursor-pointer text-[#006B68]"
            >
              {copiedId === msg.id ? (
                <><Check className="w-3 h-3 text-[#159A72]" /> Copied</>
              ) : (
                <><Copy className="w-3 h-3" /> Copy</>
              )}
            </button>
          )}
        </div>
      </div>

      {isUser && (
        <div className="w-8 h-8 rounded-lg bg-[#004F4D] text-white flex items-center justify-center shrink-0">
          <User className="w-4 h-4" />
        </div>
      )}
    </div>
  );
}

export function AiAssistantPage() {
  const { activeBusiness } = useBusiness();
  const { showError } = useNotification();

  const [messages, setMessages] = useState([
    {
      id: 'msg_welcome',
      role: 'assistant',
      text: `Hello! I am Byte Forge Copilot, your business-specific compliance intelligence assistant.\n\nI have access to your full compliance profile — approvals, application statuses, active risks, upcoming dues, and regulatory changes — so I can give you precise, contextual answers.\n\nTry asking: "What should I do next?" or "What risks need my attention?"`,
      timestamp: new Date().toISOString(),
    },
  ]);
  const [inputQuestion, setInputQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [useCopilot, setUseCopilot] = useState(true);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Update welcome message when business changes
  useEffect(() => {
    if (activeBusiness) {
      setMessages([{
        id: 'msg_welcome',
        role: 'assistant',
        text: `Business context loaded for **${activeBusiness.name}** (${activeBusiness.industry || 'General'}).\n\nI now have access to your approvals, risks, deadlines, and regulatory changes. Ask me anything about your compliance status or what to do next.`,
        timestamp: new Date().toISOString(),
      }]);
    }
  }, [activeBusiness?.id]);

  const handleSendMessage = async (textToSend = null) => {
    const question = (textToSend || inputQuestion).trim();
    if (!question || loading) return;

    if (!activeBusiness?.id) {
      showError('Please register or select an enterprise first.');
      return;
    }

    const userMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      text: question,
      timestamp: new Date().toISOString(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInputQuestion('');
    setLoading(true);

    try {
      let response;

      if (useCopilot) {
        // Use the new full-context copilot endpoint
        response = await apiClient.post(`/api/ai/copilot/${activeBusiness.id}`, {
          question,
          include_risks: true,
          include_regulatory_changes: true,
        });
      } else {
        // Fall back to basic ask endpoint
        response = await aiService.askAI(activeBusiness.id, question);
      }

      const aiMessage = {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        text: response.answer || 'No specific answer could be derived.',
        business: response.business,
        contextLoaded: response.context_loaded,
        disclaimer: response.disclaimer,
        timestamp: new Date().toISOString(),
      };
      setMessages(prev => [...prev, aiMessage]);
    } catch (err) {
      const errorMessage = {
        id: `err_${Date.now()}`,
        role: 'assistant',
        isError: true,
        text: `Error: ${err.message || 'Could not reach AI compliance model.'}`,
        timestamp: new Date().toISOString(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const clearChat = () => {
    setMessages([{
      id: 'msg_welcome',
      role: 'assistant',
      text: `Chat session refreshed. I have your compliance context for ${activeBusiness?.name || 'your enterprise'} loaded. How can I help?`,
      timestamp: new Date().toISOString(),
    }]);
  };

  return (
    <div className="space-y-5 pb-12 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-white border border-[#E2E8E7] shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172126] tracking-tight">
              Compliance Copilot
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0A4D46] text-white">
              FULL CONTEXT
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#E6F2F2] text-[#006B68]">
              Gemini + RAG
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#66757A]">
            Business:{' '}
            <span className="font-semibold text-[#006B68]">
              {activeBusiness?.name || 'Select an enterprise'}
            </span>{' '}
            {activeBusiness?.industry && `(${activeBusiness.industry})`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Copilot vs Basic toggle */}
          <label className="flex items-center gap-1.5 cursor-pointer">
            <span className="text-xs text-[#66757A]">Full Context</span>
            <div
              onClick={() => setUseCopilot(p => !p)}
              className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${useCopilot ? 'bg-[#006B68]' : 'bg-gray-200'}`}
            >
              <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${useCopilot ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </div>
          </label>
          <Button variant="outline" size="sm" icon={Trash2} onClick={clearChat}>
            Clear
          </Button>
        </div>
      </div>

      {/* Copilot Context Notice */}
      {useCopilot && activeBusiness && (
        <div className="rounded-xl bg-[#E6F7F6] border border-[#006B68]/20 px-4 py-3 flex items-start gap-2">
          <Shield className="w-4 h-4 text-[#006B68] shrink-0 mt-0.5" />
          <p className="text-xs text-[#0A4D46] leading-relaxed">
            <strong>Full Context Mode:</strong> Each answer loads your live business profile, all approval requirements and statuses,
            active compliance risks, pending dues, and relevant regulatory changes before responding.
            Answers are grounded in your actual BizClear data.
          </p>
        </div>
      )}

      {/* Suggested Questions */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-[#66757A] uppercase tracking-wider">
          Suggested Questions
        </p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSendMessage(q)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#E2E8E7] bg-white text-[#172126] hover:bg-[#F0F7F6] hover:border-[#006B68] hover:text-[#004F4D] transition-colors cursor-pointer text-left flex items-center gap-1.5"
            >
              <ChevronRight className="w-3 h-3 text-[#006B68] shrink-0" />
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Chat */}
      <Card className="flex flex-col h-[520px] shadow-xs">
        <CardContent className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map(msg => (
            <MessageBubble key={msg.id} msg={msg} copiedId={copiedId} onCopy={handleCopy} />
          ))}

          {loading && (
            <div className="flex gap-3 justify-start">
              <div className="w-8 h-8 rounded-lg bg-[#006B68] text-white flex items-center justify-center shrink-0 animate-pulse">
                <Brain className="w-4 h-4" />
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E2E8E7] text-xs flex items-center gap-2 text-[#66757A]">
                <Sparkles className="w-4 h-4 text-[#006B68] animate-spin" />
                <span>{useCopilot ? 'Loading full business context & generating answer…' : 'Consulting statutory regulations…'}</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </CardContent>

        {/* Input */}
        <div className="p-3 border-t border-[#E2E8E7] bg-white rounded-b-xl">
          <form
            onSubmit={e => { e.preventDefault(); handleSendMessage(); }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={inputQuestion}
              onChange={e => setInputQuestion(e.target.value)}
              placeholder={useCopilot
                ? 'Ask about your specific compliance status, risks, next steps…'
                : 'Ask a statutory question regarding approvals, acts, or procedures…'
              }
              disabled={loading}
              className="flex-1 px-3.5 py-2 rounded-lg border border-[#E2E8E7] text-xs sm:text-sm text-[#172126] placeholder-[#9AA5A8] focus:outline-none focus:border-[#006B68] focus:ring-2 focus:ring-[#006B68]/15"
            />
            <Button
              type="submit"
              variant="primary"
              icon={Send}
              loading={loading}
              disabled={!inputQuestion.trim() || loading}
            >
              Send
            </Button>
          </form>
          <p className="text-[10px] text-[#66757A] mt-1.5 px-1">
            Answers are based on your actual BizClear data. Verify with relevant statutory authorities before acting.
          </p>
        </div>
      </Card>
    </div>
  );
}
