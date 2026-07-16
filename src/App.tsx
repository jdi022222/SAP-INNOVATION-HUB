import React, { useState, useRef, useEffect } from "react";
import { 
  motion, 
  AnimatePresence 
} from "motion/react";
import { 
  Play, 
  RefreshCw, 
  Copy, 
  Check, 
  MessageSquare, 
  AlertTriangle, 
  Info, 
  ShieldAlert, 
  ChevronRight, 
  Send, 
  Sparkles, 
  FileCode, 
  BarChart3, 
  AlertCircle, 
  ArrowRight,
  BookOpen,
  HelpCircle,
  TrendingUp,
  Cpu,
  Layers,
  Zap,
  DollarSign,
  Maximize2,
  Clock
} from "lucide-react";

// Types matching the server interface
interface LineComment {
  lineNum: number;
  originalLineNum: number;
  type: 'Inline Declaration' | 'Obsolete Replace' | 'Clean Core Violation' | 'Performance' | 'Standard Access' | 'Style';
  severity: 'Critical' | 'Warning' | 'Info';
  message: string;
  suggestedText?: string;
}

interface AnalyzeResponse {
  refactoredCode: string;
  originalCode: string;
  scores: {
    cleanCoreScore: number;
    modernizationScore: number;
    performanceScore: number;
    overallGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  };
  metrics: {
    obsoleteStatementsCount: number;
    inlineDeclarationsApplied: number;
    cleanCoreViolationsCount: number;
    performanceIssuesCount: number;
  };
  comments: LineComment[];
  warnings?: string[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: Date;
}

// Predefined Legacy ABAP Sample Codes
const SAMPLE_CODES = [
  {
    id: "sample1",
    title: "변수 선언 & SQL 현대화",
    subtitle: "인라인 선언 & 호스트 변수",
    description: "구식 선언 및 쉼표 없는 SELECT 구문을 인라인 선언 및 최신 Open SQL로 리팩토링합니다.",
    code: `* Legacy Variable Declaration & Old SQL Style
DATA: lv_carrid TYPE s_carr_id,
      lv_connid TYPE s_conn_id,
      lt_flights TYPE TABLE OF spfli,
      wa_flight TYPE spfli.

lv_carrid = 'AA'.
lv_connid = '0017'.

SELECT * FROM spfli
  INTO TABLE lt_flights
  WHERE carrid = lv_carrid
    AND connid = lv_connid.

LOOP AT lt_flights INTO wa_flight.
  WRITE: / wa_flight-carrid, wa_flight-connid.
ENDLOOP.`
  },
  {
    id: "sample2",
    title: "구식 Table & Header Line",
    subtitle: "OCCURS & Header Line 대체",
    description: "OCCURS 및 Header Line, MOVE 구문 등 Obsolete 문법을 S/4HANA 표준 규격으로 변환합니다.",
    code: `* Legacy Internal Table with Header Line & MOVE TO, OCCURS
DATA: lt_data TYPE spfli OCCURS 0 WITH HEADER LINE.
DATA: lv_index TYPE i.

SELECT * FROM spfli INTO TABLE lt_data.

LOOP AT lt_data.
  MOVE sy-tabix TO lv_index.
  WRITE: / lv_index, lt_data-carrid.
ENDLOOP.`
  },
  {
    id: "sample3",
    title: "표준 테이블 직접 수정",
    subtitle: "Clean Core 위반 방지",
    description: "SAP 표준 테이블 직접 수정(VBAK UPDATE)에 대한 클린 코어 위반 및 보안 리스크를 경고합니다.",
    code: `* Direct Modification of Standard SAP Tables
DATA: wa_vbak TYPE vbak.

SELECT SINGLE * FROM vbak INTO wa_vbak
  WHERE vbeln = '0000000001'.

IF sy-subrc = 0.
  wa_vbak-erdat = sy-datum.
  " CRITICAL VIOLATION: Directly modifying SAP standard table
  UPDATE vbak FROM wa_vbak.
  IF sy-subrc = 0.
    COMMIT WORK.
  ENDIF.
ENDIF.`
  }
];

// Interactive chat presets / suggestion chips
const CHAT_PRESETS = [
  "SELECT SINGLE 대신 SELECT UP TO 1 ROWS로 최적화해줘",
  "성능 최적화 관점에서 다시 한 번 검토해줘",
  "변수 명명 규칙을 더 가독성 있게 수정해줘",
  "이 코드의 핵심 비즈니스 로직을 상세히 주석으로 추가해줘"
];

export default function App() {
  const [legacyCode, setLegacyCode] = useState<string>(SAMPLE_CODES[0].code);
  const [analysisResult, setAnalysisResult] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingStep, setLoadingStep] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [showErrorDetail, setShowErrorDetail] = useState<boolean>(false);
  const [copiedOriginal, setCopiedOriginal] = useState<boolean>(false);
  const [copiedRefactored, setCopiedRefactored] = useState<boolean>(false);
  const [activeTooltipLine, setActiveTooltipLine] = useState<number | null>(null);

  // ROI Calculator states
  const [legacyLines, setLegacyLines] = useState<number>(15000);

  // Chat/Fine-tuning state
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [userInput, setUserInput] = useState<string>("");
  const [chatLoading, setChatLoading] = useState<boolean>(false);

  // Scroll synchronization refs
  const originalEditorRef = useRef<HTMLTextAreaElement>(null);
  const originalLineCounterRef = useRef<HTMLDivElement>(null);
  const refactoredEditorRef = useRef<HTMLDivElement>(null);
  const refactoredLineCounterRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const editorSectionRef = useRef<HTMLDivElement>(null);

  // Synchronize scrolling for original editor line count
  const handleOriginalScroll = () => {
    if (originalEditorRef.current && originalLineCounterRef.current) {
      originalLineCounterRef.current.scrollTop = originalEditorRef.current.scrollTop;
    }
  };

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory, chatLoading]);

  // Load preset sample code
  const loadPreset = (presetCode: string) => {
    setLegacyCode(presetCode);
    setAnalysisResult(null);
    setChatHistory([]);
    setErrorMsg(null);
    // Smooth scroll down to workspace
    editorSectionRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Smooth scroll to element helper
  const scrollToWorkspace = () => {
    editorSectionRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Core Analysis triggering
  const analyzeABAPCode = async () => {
    if (!legacyCode.trim()) {
      setErrorMsg("분석할 ABAP 코드를 먼저 입력해주세요.");
      setErrorDetail(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setErrorDetail(null);
    setShowErrorDetail(false);
    
    // Simulate interactive analysis phases for premium UX
    const steps = [
      "Legacy ABAP 구문 파싱 중...",
      "S/4HANA 호환성 검사 및 Obsolete 구문 스캐닝 중...",
      "Clean Core 위반 패턴 매핑 중...",
      "최신 Inline Declaration 변환 및 AI 코드 최적화 중...",
    ];

    let currentStep = 0;
    setLoadingStep(steps[0]);
    const stepInterval = setInterval(() => {
      currentStep++;
      if (currentStep < steps.length) {
        setLoadingStep(steps[currentStep]);
      }
    }, 900);

    try {
      const response = await fetch("/api/abap/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: legacyCode })
      });

      const responseText = await response.text();
      clearInterval(stepInterval);

      if (!response.ok) {
        let errorMessage = "분석 과정 중 서버에서 에러가 발생했습니다.";
        try {
          const parsedError = JSON.parse(responseText);
          errorMessage = parsedError.error || parsedError.details || errorMessage;
        } catch (e) {
          // If not JSON, it is HTML or text error
        }
        setErrorMsg(errorMessage);
        setErrorDetail(responseText);
        setAnalysisResult(null);
        return;
      }

      let data: AnalyzeResponse;
      try {
        data = JSON.parse(responseText);
      } catch (jsonErr: any) {
        setErrorMsg("서버로부터 올바르지 않은 형식의 데이터가 수신되었습니다 (JSON 파싱 에러).");
        setErrorDetail(`[수신된 원본 데이터 전문]\n\n${responseText}\n\n[파싱 에러 메시지]\n${jsonErr.message}`);
        setAnalysisResult(null);
        return;
      }

      setAnalysisResult(data);
      // Initialize chat history with welcome assistant greeting
      setChatHistory([
        {
          id: "welcome",
          role: "assistant",
          text: `안녕하세요! 레거시 ABAP 코드에 대한 분석 및 S/4HANA 리팩토링이 완료되었습니다. 
종합 등급은 **${data.scores.overallGrade}** 입니다.

- **클린 코어 점수**: ${data.scores.cleanCoreScore}점
- **현대화 수준**: ${data.scores.modernizationScore}점
- **성능 최적화**: ${data.scores.performanceScore}점

코드 우측의 카테고리별 개선 내역 탭을 누르면, 적용된 변환 규칙을 구체적으로 확인하실 수 있습니다. 코드에 대해 추가로 보완하고 싶거나 미세 조정이 필요한 부분이 있다면 하단 채팅창에 요청해주세요!`,
          timestamp: new Date()
        }
      ]);
    } catch (err: any) {
      clearInterval(stepInterval);
      setErrorMsg("서버와 통신하는 과정에서 예외가 발생했습니다.");
      setErrorDetail(err.stack || err.message || JSON.stringify(err));
      setAnalysisResult(null);
    } finally {
      setLoading(false);
    }
  };

  // Chat message sending for fine-tuning
  const sendChatMessage = async (customPrompt?: string) => {
    const promptToSend = customPrompt || userInput;
    if (!promptToSend.trim() || !analysisResult) return;

    const userMsg: ChatMessage = {
      id: Math.random().toString(),
      role: "user",
      text: promptToSend,
      timestamp: new Date()
    };

    setChatHistory(prev => [...prev, userMsg]);
    if (!customPrompt) setUserInput("");
    setChatLoading(true);
    setErrorMsg(null);
    setErrorDetail(null);
    setShowErrorDetail(false);

    try {
      const response = await fetch("/api/abap/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          history: chatHistory,
          currentOriginalCode: analysisResult.originalCode,
          currentRefactoredCode: analysisResult.refactoredCode,
          userPrompt: promptToSend
        })
      });

      const responseText = await response.text();

      if (!response.ok) {
        let errorMessage = "채팅 응답을 받아오는 도중 에러가 발생했습니다.";
        try {
          const parsedError = JSON.parse(responseText);
          errorMessage = parsedError.error || parsedError.details || errorMessage;
        } catch (e) {}

        setErrorMsg(errorMessage);
        setErrorDetail(responseText);

        const errorAssistantMsg: ChatMessage = {
          id: Math.random().toString(),
          role: "assistant",
          text: `오류가 발생하여 요청을 처리하지 못했습니다: ${errorMessage}`,
          timestamp: new Date()
        };
        setChatHistory(prev => [...prev, errorAssistantMsg]);
        return;
      }

      let data: any;
      try {
        data = JSON.parse(responseText);
      } catch (jsonErr: any) {
        setErrorMsg("서버로부터 올바르지 않은 형식의 대화 데이터가 수신되었습니다.");
        setErrorDetail(`[수신된 원본 데이터 전문]\n\n${responseText}`);
        return;
      }

      // Update refactored code and metadata if they are updated
      setAnalysisResult(prev => {
        if (!prev) return null;
        return {
          ...prev,
          refactoredCode: data.updatedRefactoredCode,
          scores: data.scores || prev.scores,
          comments: data.comments || prev.comments,
        };
      });

      const assistantMsg: ChatMessage = {
        id: Math.random().toString(),
        role: "assistant",
        text: data.explanation,
        timestamp: new Date()
      };

      setChatHistory(prev => [...prev, assistantMsg]);
    } catch (err: any) {
      setErrorMsg("채팅 중 통신 예외가 발생했습니다.");
      setErrorDetail(err.stack || err.message || JSON.stringify(err));
      const errorAssistantMsg: ChatMessage = {
        id: Math.random().toString(),
        role: "assistant",
        text: `죄송합니다. 오류가 발생하여 요청을 처리하지 못했습니다: ${err.message}`,
        timestamp: new Date()
      };
      setChatHistory(prev => [...prev, errorAssistantMsg]);
    } finally {
      setChatLoading(false);
    }
  };

  // Helper for copying text to clipboard
  const copyToClipboard = (text: string, isOriginal: boolean) => {
    navigator.clipboard.writeText(text);
    if (isOriginal) {
      setCopiedOriginal(true);
      setTimeout(() => setCopiedOriginal(false), 2000);
    } else {
      setCopiedRefactored(true);
      setTimeout(() => setCopiedRefactored(false), 2000);
    }
  };

  // Map severities to visual styling
  const getSeverityBadge = (severity: 'Critical' | 'Warning' | 'Info') => {
    switch (severity) {
      case 'Critical':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/10 text-red-400 border border-red-500/20 uppercase tracking-wider">
            <ShieldAlert className="w-3 h-3" /> Critical
          </span>
        );
      case 'Warning':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 uppercase tracking-wider">
            <AlertTriangle className="w-3 h-3" /> Warning
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20 uppercase tracking-wider">
            <Info className="w-3 h-3" /> Info
          </span>
        );
    }
  };

  const getTypeBadge = (type: string) => {
    const baseStyle = "px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase";
    switch (type) {
      case 'Inline Declaration':
        return <span className={`${baseStyle} bg-purple-500/10 text-purple-300 border border-purple-500/20`}>INLINE</span>;
      case 'Obsolete Replace':
        return <span className={`${baseStyle} bg-amber-500/10 text-amber-300 border border-amber-500/20`}>OBSOLETE</span>;
      case 'Clean Core Violation':
        return <span className={`${baseStyle} bg-rose-500/10 text-rose-300 border border-rose-500/20`}>CLEAN CORE</span>;
      case 'Performance':
        return <span className={`${baseStyle} bg-emerald-500/10 text-emerald-300 border border-emerald-500/20`}>PERF</span>;
      case 'Standard Access':
        return <span className={`${baseStyle} bg-sky-500/10 text-sky-300 border border-sky-500/20`}>STANDARD</span>;
      default:
        return <span className={`${baseStyle} bg-gray-500/10 text-gray-300 border border-gray-500/20`}>STYLE</span>;
    }
  };

  // ROI Business calculations
  const savedHours = Math.round((legacyLines / 100) * 1.5);
  const costSavings = (savedHours * 85).toLocaleString(); // assuming average developer rate $85/hr

  // Split lines to map with line numbers
  const originalLines = legacyCode.split("\n");
  const refactoredLines = analysisResult ? analysisResult.refactoredCode.split("\n") : [];

  return (
    <div id="app_root" className="min-h-screen bg-white text-[#1d1d1f] font-sans antialiased selection:bg-[#0066cc]/10 selection:text-[#0066cc]">
      
      {/* A. Global Apple Navigation Bar */}
      <nav id="global_nav" className="h-11 bg-black text-white text-[12px] font-normal tracking-tight z-50 sticky top-0">
        <div className="max-w-5xl mx-auto h-full px-6 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-white" />
            <span className="font-semibold tracking-wider text-white">SAP INNOVATION HUB</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-[#cccccc]">
            <a href="#overview" className="hover:text-white transition">Overview</a>
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#workspace" className="hover:text-white transition">Studio</a>
            <a href="#roi" className="hover:text-white transition">ROI Guide</a>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-[10px] bg-white/10 text-[#cccccc] px-2 py-0.5 rounded border border-white/5 font-mono">
              Enterprise Secure
            </span>
          </div>
        </div>
      </nav>

      {/* B. Sub Nav (Frosted Glass style) */}
      <nav id="sub_nav" className="sticky top-11 h-13 bg-[#f5f5f7]/80 backdrop-blur-md border-b border-[#e0e0e0] z-40 transition-all">
        <div className="max-w-5xl mx-auto h-full px-6 flex items-center justify-between">
          <div className="flex items-baseline gap-2.5">
            <span className="text-lg font-semibold tracking-tight text-[#1d1d1f]">ABAP Assistant</span>
            <span className="text-xs text-[#7a7a7a]">v2.4 (S/4HANA Compliance Engine)</span>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={scrollToWorkspace}
              className="bg-[#0066cc] text-white text-[12px] font-medium px-4 py-1.5 rounded-full hover:bg-[#0071e3] transition active:scale-[0.97] cursor-pointer"
            >
              어시스턴트 실행하기
            </button>
          </div>
        </div>
      </nav>

      {/* C. Hero Tile - Light/Aesthetic presentation */}
      <header id="overview" className="bg-white py-16 md:py-24 overflow-hidden border-b border-[#f5f5f7]">
        <div className="max-w-4xl mx-auto px-6 text-center space-y-6">
          <motion.span 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-[11px] font-bold tracking-widest text-[#0066cc] uppercase block"
          >
            S/4HANA Modernization Core
          </motion.span>
          <motion.h2 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-4xl md:text-6xl font-semibold text-[#1d1d1f] tracking-tight leading-tight"
          >
            레거시 ABAP의 미래.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#0066cc] via-indigo-600 to-purple-600 font-extrabold">Clean Core로 완성되다.</span>
          </motion.h2>
          <motion.p 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl text-[#7a7a7a] max-w-2xl mx-auto leading-relaxed font-light"
          >
            수동 컨버전의 한계를 넘어, 최상급 LLM 분석력으로 SAP S/4HANA 표준 문법과 클린 코어 원칙에 완벽히 부합하는 스마트 리팩토링 시스템을 경험하십시오.
          </motion.p>

          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3 }}
            className="pt-4 flex flex-wrap justify-center gap-3"
          >
            <button 
              onClick={scrollToWorkspace}
              className="bg-[#0066cc] text-white text-sm font-medium px-6 py-3 rounded-full hover:bg-[#0071e3] transition-all flex items-center gap-1.5 active:scale-[0.95] cursor-pointer"
            >
              시작하기 <ArrowRight className="w-4 h-4" />
            </button>
            <a 
              href="#roi"
              className="bg-[#fafafc] border border-[#e0e0e0] text-[#1d1d1f] text-sm font-medium px-6 py-3 rounded-full hover:bg-[#f5f5f7] transition-all flex items-center gap-1.5 cursor-pointer"
            >
              ROI 분석 보기
            </a>
          </motion.div>
        </div>
      </header>

      {/* D. Features Spotlights */}
      <section id="features" className="bg-[#fafafc] py-16 border-b border-[#e0e0e0]">
        <div className="max-w-5xl mx-auto px-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Feature 1 */}
            <div className="bg-white border border-[#e0e0e0] rounded-2xl p-6 hover:shadow-md transition">
              <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-[#0066cc] mb-4">
                <FileCode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#1d1d1f] mb-2">Dual-Pane Live Editor</h3>
              <p className="text-xs text-[#7a7a7a] leading-relaxed">
                좌측 레거시 ABAP과 우측 리팩토링 코드가 나란히 배치되는 고해상도 워크스페이스에서 변경점과 인라인 주석을 한눈에 대조하세요.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="bg-white border border-[#e0e0e0] rounded-2xl p-6 hover:shadow-md transition">
              <div className="w-10 h-10 rounded-full bg-purple-50 flex items-center justify-center text-purple-600 mb-4">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#1d1d1f] mb-2">Clean Core Dashboard</h3>
              <p className="text-xs text-[#7a7a7a] leading-relaxed">
                SAP 표준 테이블 직접 액세스, 구식 구문 이탈 수준 등을 지표로 환산하여 클린 코어 기여도를 실시간 종합 등급(A~F)으로 시각화합니다.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="bg-white border border-[#e0e0e0] rounded-2xl p-6 hover:shadow-md transition">
              <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 mb-4">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#1d1d1f] mb-2">Interactive Fine-tuning</h3>
              <p className="text-xs text-[#7a7a7a] leading-relaxed">
                AI와 실시간 대화를 통해 "성능 최적화 강화", "SELECT SINGLE 최적화" 등 비즈니스 요구에 맞게 코드를 동적으로 튜닝하고 조정할 수 있습니다.
              </p>
            </div>

          </div>
        </div>
      </section>

      {/* E. Interactive Code Workspace & Studio (Primary Interface) */}
      <section id="workspace" ref={editorSectionRef} className="bg-white py-12">
        <div className="max-w-5xl mx-auto px-6 space-y-8">
          
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[#e0e0e0]">
            <div>
              <span className="text-[10px] font-bold tracking-wider text-[#0066cc] uppercase block mb-1">STATION 1</span>
              <h3 className="text-xl md:text-2xl font-bold text-[#1d1d1f] tracking-tight flex items-center gap-1.5">
                <Cpu className="w-5 h-5 text-[#0066cc]" />
                ABAP Modernization Studio
              </h3>
              <p className="text-xs text-[#7a7a7a] mt-1">
                아래 예시 템플릿을 선택하거나, 마이그레이션이 필요한 ABAP 코드를 좌측 에디터에 붙여넣어 검증을 시작하십시오.
              </p>
            </div>

            {/* Premium Preset Select Chips */}
            <div className="flex flex-wrap gap-2">
              {SAMPLE_CODES.map((preset) => (
                <button
                  key={preset.id}
                  id={`preset_btn_${preset.id}`}
                  onClick={() => loadPreset(preset.code)}
                  className="px-3.5 py-2 rounded-full text-xs font-medium border bg-[#fafafc] hover:bg-[#f5f5f7] text-[#1d1d1f] border-[#e0e0e0] transition-all flex items-center gap-1.5 cursor-pointer active:scale-[0.96]"
                >
                  <FileCode className="w-3.5 h-3.5 text-[#0066cc]" />
                  <span>{preset.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Clean Core Score Dashboard (Visible when analyzed) */}
          <AnimatePresence mode="wait">
            {analysisResult && (
              <motion.section
                key="dashboard"
                id="score_dashboard"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="grid grid-cols-1 lg:grid-cols-4 gap-4 bg-[#fafafc] border border-[#e0e0e0] p-5 rounded-2xl"
              >
                {/* Score Column 1: Clean Core Circle Grade */}
                <div className="bg-white border border-[#e0e0e0] rounded-xl p-4 flex flex-col items-center justify-center relative overflow-hidden shadow-sm">
                  <span className="text-[9px] font-bold tracking-wider text-[#7a7a7a] uppercase">COMPLIANCE GRADE</span>
                  <div className="relative mt-2.5 flex items-center justify-center">
                    <div className="w-20 h-20 rounded-full border-2 border-[#f5f5f7] flex items-center justify-center bg-white shadow-inner">
                      <span className="text-3xl font-bold tracking-tight text-[#0066cc]">
                        {analysisResult.scores.overallGrade}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#7a7a7a] mt-3.5 text-center leading-relaxed">
                    {analysisResult.scores.overallGrade === 'A' || analysisResult.scores.overallGrade === 'B' 
                      ? "권장 Clean Core 준수 수준입니다." 
                      : "보안 오류 및 SAP 표준 침해가 발견되었습니다."}
                  </p>
                </div>

                {/* Score Column 2: 3 indicators */}
                <div className="lg:col-span-2 bg-white border border-[#e0e0e0] rounded-xl p-4 shadow-sm space-y-3 flex flex-col justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#7a7a7a] uppercase border-b border-[#f5f5f7] pb-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-[#0066cc]" />
                    Clean Core & Quality Indexes
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* Gauge 1 */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#1d1d1f] font-medium">Clean Core</span>
                        <span className="text-[#0066cc] font-bold">{analysisResult.scores.cleanCoreScore}</span>
                      </div>
                      <div className="h-1.5 w-full bg-[#f5f5f7] rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-[#0066cc] rounded-full transition-all duration-1000"
                          style={{ width: `${analysisResult.scores.cleanCoreScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Gauge 2 */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#1d1d1f] font-medium">Modernization</span>
                        <span className="text-purple-600 font-bold">{analysisResult.scores.modernizationScore}</span>
                      </div>
                      <div className="h-1.5 w-full bg-[#f5f5f7] rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-purple-600 rounded-full transition-all duration-1000"
                          style={{ width: `${analysisResult.scores.modernizationScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Gauge 3 */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#1d1d1f] font-medium">Performance</span>
                        <span className="text-emerald-600 font-bold">{analysisResult.scores.performanceScore}</span>
                      </div>
                      <div className="h-1.5 w-full bg-[#f5f5f7] rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-500 rounded-full transition-all duration-1000"
                          style={{ width: `${analysisResult.scores.performanceScore}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="text-[9px] text-[#7a7a7a] leading-tight">
                    * 표준 테이블 직접 수정 방지, S/4HANA Inline DATA 문법, SELECT 인덱스 및 루프 중첩 검출 기준 점수입니다.
                  </div>
                </div>

                {/* Score Column 3: Summary Counter box */}
                <div className="bg-white border border-[#e0e0e0] rounded-xl p-4 shadow-sm flex flex-col justify-between">
                  <span className="text-[10px] font-bold tracking-wider text-[#7a7a7a] uppercase border-b border-[#f5f5f7] pb-1.5">Detection Stats</span>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div className="bg-[#fafafc] p-2 rounded border border-[#e0e0e0]/50 text-center">
                      <span className="text-[8px] text-[#7a7a7a] block">Clean Core 위반</span>
                      <span className={`text-xs font-bold ${analysisResult.metrics.cleanCoreViolationsCount > 0 ? 'text-rose-500' : 'text-[#1d1d1f]'}`}>
                        {analysisResult.metrics.cleanCoreViolationsCount}건
                      </span>
                    </div>
                    <div className="bg-[#fafafc] p-2 rounded border border-[#e0e0e0]/50 text-center">
                      <span className="text-[8px] text-[#7a7a7a] block">인라인 DATA</span>
                      <span className="text-xs font-bold text-purple-600">
                        {analysisResult.metrics.inlineDeclarationsApplied}건
                      </span>
                    </div>
                    <div className="bg-[#fafafc] p-2 rounded border border-[#e0e0e0]/50 text-center">
                      <span className="text-[8px] text-[#7a7a7a] block">구식 구문 대체</span>
                      <span className="text-xs font-bold text-amber-600">
                        {analysisResult.metrics.obsoleteStatementsCount}건
                      </span>
                    </div>
                    <div className="bg-[#fafafc] p-2 rounded border border-[#e0e0e0]/50 text-center">
                      <span className="text-[8px] text-[#7a7a7a] block">성능 개선 추천</span>
                      <span className="text-xs font-bold text-emerald-600">
                        {analysisResult.metrics.performanceIssuesCount}건
                      </span>
                    </div>
                  </div>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Warnings Notification */}
          {analysisResult && analysisResult.warnings && analysisResult.warnings.length > 0 && (
            <div className="bg-[#fafafc] border border-[#e0e0e0] rounded-xl p-4 flex items-start gap-3 text-xs text-[#1d1d1f]">
              <AlertCircle className="w-4.5 h-4.5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-semibold text-amber-600 block">시스템 분석 보완 안내</span>
                <ul className="list-disc pl-4 space-y-1 text-[#7a7a7a]">
                  {analysisResult.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* DUAL-PANE CODES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            
            {/* Left Panel: Legacy Input */}
            <div className="bg-white border border-[#e0e0e0] rounded-2xl flex flex-col overflow-hidden shadow-sm hover:shadow-md transition min-h-[550px]">
              
              {/* Header */}
              <div className="px-4 py-3 bg-[#fafafc] border-b border-[#e0e0e0] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                  <span className="text-xs font-semibold text-[#1d1d1f]">Legacy ABAP Source (ECC 6.0)</span>
                </div>
                <button
                  id="copy_original_btn"
                  onClick={() => copyToClipboard(legacyCode, true)}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-[#f5f5f7] border border-[#e0e0e0] text-[#1d1d1f] text-[10px] font-medium transition flex items-center gap-1 cursor-pointer"
                >
                  {copiedOriginal ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedOriginal ? "복사됨" : "복사"}</span>
                </button>
              </div>

              {/* Code input field */}
              <div className="flex-1 flex overflow-hidden font-mono text-[12px] bg-[#fafafc]">
                <div 
                  ref={originalLineCounterRef}
                  className="w-10 bg-[#f5f5f7] select-none border-r border-[#e0e0e0] text-[#7a7a7a] text-right pr-2 py-4 overflow-hidden"
                >
                  {originalLines.map((_, i) => (
                    <div key={i} className="leading-5 h-5">{i + 1}</div>
                  ))}
                </div>
                <textarea
                  id="original_abap_editor"
                  ref={originalEditorRef}
                  value={legacyCode}
                  onChange={(e) => setLegacyCode(e.target.value)}
                  onScroll={handleOriginalScroll}
                  placeholder="여기에 레거시 ABAP 코드를 직접 붙여넣거나, 상단 프리셋 칩들을 눌러보세요..."
                  className="flex-1 bg-transparent border-0 outline-none p-4 text-[#1d1d1f] placeholder-slate-400 resize-none font-mono leading-5 overflow-auto focus:ring-0 focus:outline-none"
                />
              </div>

              {/* Action Trigger */}
              <div className="p-3.5 bg-[#fafafc] border-t border-[#e0e0e0] flex items-center justify-between">
                <span className="text-[10px] text-[#7a7a7a] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#0066cc]" />
                  실시간 코드 마스킹 필터 작동 중
                </span>
                <button
                  id="analyze_action_btn"
                  onClick={analyzeABAPCode}
                  disabled={loading}
                  className="px-5 py-2 rounded-full bg-[#0066cc] hover:bg-[#0071e3] disabled:bg-[#0066cc]/40 text-white text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shadow-sm"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      <span>{loadingStep || "현대화 리팩토링 진행 중..."}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-white fill-current" />
                      <span>분석 및 S/4HANA 리팩토링</span>
                    </>
                  )}
                </button>
              </div>

            </div>

            {/* Right Panel: Refactored Code Viewer */}
            <div className="bg-[#1d1d1f] text-[#f5f5f7] border border-black/20 rounded-2xl flex flex-col overflow-hidden shadow-lg min-h-[550px]">
              
              {/* Header */}
              <div className="px-4 py-3 bg-[#272729] border-b border-[#252527] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-semibold text-white tracking-wide">Refactored ABAP Compliant (S/4HANA)</span>
                </div>
                {analysisResult && (
                  <button
                    id="copy_refactored_btn"
                    onClick={() => copyToClipboard(analysisResult.refactoredCode, false)}
                    className="px-2.5 py-1 rounded-full bg-[#2a2a2c] hover:bg-[#252527] border border-[#252527] text-white text-[10px] font-medium transition flex items-center gap-1 cursor-pointer"
                  >
                    {copiedRefactored ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedRefactored ? "복사됨" : "복사"}</span>
                  </button>
                )}
              </div>

              {/* View area with line highlighting comments */}
              <div className="flex-1 flex overflow-hidden font-mono text-[12px] bg-[#1d1d1f] relative">
                {analysisResult ? (
                  <>
                    <div 
                      ref={refactoredLineCounterRef}
                      className="w-10 bg-[#252527] select-none border-r border-[#2a2a2c] text-slate-500 text-right pr-2 py-4 overflow-hidden"
                    >
                      {refactoredLines.map((_, i) => {
                        const lineNum = i + 1;
                        const comment = analysisResult.comments.find(c => c.lineNum === lineNum);
                        return (
                          <div 
                            key={i} 
                            className={`leading-5 h-5 ${comment ? 'text-[#0066cc] font-bold' : ''}`}
                          >
                            {lineNum}
                          </div>
                        );
                      })}
                    </div>

                    <div 
                      ref={refactoredEditorRef}
                      className="flex-1 p-4 overflow-auto leading-5 text-slate-300 relative space-y-0 custom-scrollbar select-text"
                    >
                      {refactoredLines.map((line, idx) => {
                        const lineNum = idx + 1;
                        const lineComment = analysisResult.comments.find(c => c.lineNum === lineNum);
                        const isHighlighted = !!lineComment;

                        let bgClass = "hover:bg-[#272729]/50 transition duration-150";
                        if (isHighlighted) {
                          if (lineComment.severity === 'Critical') bgClass = "bg-red-950/40 hover:bg-red-950/60 transition";
                          else if (lineComment.severity === 'Warning') bgClass = "bg-yellow-950/20 hover:bg-yellow-950/40 transition";
                          else bgClass = "bg-[#0066cc]/10 hover:bg-[#0066cc]/20 transition";
                        }

                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              if (isHighlighted) {
                                setActiveTooltipLine(activeTooltipLine === lineNum ? null : lineNum);
                              }
                            }}
                            className={`relative px-1.5 rounded flex items-center group cursor-pointer leading-5 h-5 ${bgClass}`}
                          >
                            <span className="whitespace-pre font-mono text-slate-300">{line || " "}</span>
                            
                            {/* Marker Flag */}
                            {isHighlighted && (
                              <div className="absolute right-3 flex items-center gap-1.5">
                                {getTypeBadge(lineComment.type)}
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2997ff] animate-ping" />
                              </div>
                            )}

                            {/* Floating Tooltip Bubble inside Right Pane */}
                            <AnimatePresence>
                              {activeTooltipLine === lineNum && isHighlighted && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.95, y: 5 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: 5 }}
                                  className="absolute z-50 left-4 right-4 top-6 p-4 bg-white text-[#1d1d1f] rounded-xl shadow-2xl border border-[#e0e0e0] font-sans select-text cursor-default"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-between pb-2 border-b border-[#f5f5f7]">
                                    <div className="flex items-center gap-1.5">
                                      {getSeverityBadge(lineComment.severity)}
                                      {getTypeBadge(lineComment.type)}
                                    </div>
                                    <button 
                                      className="text-[#7a7a7a] hover:text-[#1d1d1f] font-semibold text-xs px-1"
                                      onClick={() => setActiveTooltipLine(null)}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                  <div className="py-3 space-y-2.5">
                                    <p className="text-xs leading-relaxed font-normal text-[#1d1d1f]">
                                      {lineComment.message}
                                    </p>
                                    {lineComment.suggestedText && (
                                      <div className="bg-[#f5f5f7] p-2 rounded-lg border border-[#e0e0e0]">
                                        <span className="text-[9px] text-[#7a7a7a] font-mono block mb-1 uppercase tracking-wider">Suggested Clean ABAP</span>
                                        <code className="text-[11px] font-mono text-[#0066cc] block break-all whitespace-pre-wrap">{lineComment.suggestedText}</code>
                                      </div>
                                    )}
                                  </div>
                                  <div className="pt-2 text-[10px] text-[#7a7a7a] border-t border-[#f5f5f7] flex justify-between">
                                    <span>Refactored line #{lineComment.lineNum}</span>
                                    {lineComment.originalLineNum > 0 && (
                                      <span>Original line #{lineComment.originalLineNum}</span>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#cccccc]/40 bg-black/10">
                    <Play className="w-10 h-10 mb-2 text-[#cccccc]/20" />
                    <p className="text-xs max-w-sm leading-relaxed font-light">
                      좌측 레거시 ABAP 소스코드를 확인하고 "S/4HANA 리팩토링" 분석을 클릭하십시오. AI가 리팩토링한 Clean 코드가 이곳에 라인별 피드백 툴팁과 함께 로드됩니다.
                    </p>
                  </div>
                )}
              </div>

              {/* Action bar status */}
              <div className="px-4 py-3 bg-[#272729] text-xs text-[#cccccc]/70 border-t border-[#252527] flex items-center justify-between">
                {analysisResult ? (
                  <>
                    <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                      <Check className="w-3.5 h-3.5" />
                      S/4HANA 리팩토링 완벽 매핑
                    </span>
                    <span className="text-[10px] font-light">줄 옆의 하이라이트를 클릭하여 AI 상세 가이드 툴팁을 보십시오.</span>
                  </>
                ) : (
                  <span>분석 결과 대기 중</span>
                )}
              </div>

            </div>

          </div>

          {/* Detailed Comment Feed List below Editor */}
          {analysisResult && analysisResult.comments && analysisResult.comments.length > 0 && (
            <div className="bg-white border border-[#e0e0e0] rounded-2xl p-6 space-y-4 shadow-sm">
              <h3 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-2 border-b border-[#f5f5f7] pb-3">
                <AlertCircle className="w-4.5 h-4.5 text-[#0066cc]" />
                라인별 피드백 상세 분석 피드 ({analysisResult.comments.length}건)
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
                {analysisResult.comments.map((comment, index) => (
                  <div
                    key={index}
                    onClick={() => {
                      setActiveTooltipLine(comment.lineNum);
                      if (refactoredEditorRef.current) {
                        const children = refactoredEditorRef.current.children;
                        if (children && children[comment.lineNum - 1]) {
                          children[comment.lineNum - 1].scrollIntoView({ behavior: "smooth", block: "center" });
                        }
                      }
                    }}
                    className="p-4 bg-[#fafafc] border border-[#e0e0e0]/70 rounded-xl hover:border-[#0066cc]/40 transition duration-150 cursor-pointer flex flex-col justify-between space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#7a7a7a] font-mono">
                        Line #{comment.lineNum} {comment.originalLineNum > 0 && `(Original #${comment.originalLineNum})`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {getSeverityBadge(comment.severity)}
                        {getTypeBadge(comment.type)}
                      </div>
                    </div>

                    <p className="text-xs text-[#1d1d1f] leading-relaxed font-normal">
                      {comment.message}
                    </p>

                    {comment.suggestedText && (
                      <div className="bg-[#1d1d1f] p-2 rounded-lg text-[10px] text-emerald-400 font-mono overflow-x-auto whitespace-pre leading-normal">
                        {comment.suggestedText}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* F. Interactive iMessage-Style Chat Bot (Prompt box) */}
          <section id="interactive_chat_section" className="bg-[#fafafc] border border-[#e0e0e0] rounded-2xl overflow-hidden flex flex-col">
            
            {/* Chat header */}
            <div className="px-5 py-3.5 bg-white border-b border-[#e0e0e0] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0066cc]" />
                <span className="text-xs font-semibold text-[#1d1d1f]">Interactive Chat Agent</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-[#7a7a7a]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>대화식 코드 미세 조정 가능</span>
              </div>
            </div>

            {/* Chat message logs */}
            <div className="p-5 h-[320px] overflow-y-auto space-y-4 bg-white/50 custom-scrollbar">
              {chatHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-[#7a7a7a] py-8">
                  <MessageSquare className="w-8 h-8 mb-2 text-[#e0e0e0]" />
                  <p className="text-xs max-w-sm font-light">
                    상단 레거시 코드를 먼저 "S/4HANA 리팩토링" 하십시오. 그 후에 "SELECT SINGLE을 SELECT UP TO 1 ROWS로 최적화해줘" 등 AI와 실시간으로 코드를 점진적으로 보완하고 세부 튜닝하실 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {chatHistory.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-3.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      {msg.role === "assistant" && (
                        <div className="p-1 rounded-full bg-blue-50 border border-blue-100 text-[#0066cc] flex-shrink-0 mt-0.5">
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div className={`max-w-[80%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "bg-[#0066cc] text-white rounded-tr-none shadow-sm font-medium"
                          : "bg-[#f5f5f7] text-[#1d1d1f] border border-[#e0e0e0] rounded-tl-none font-normal"
                      }`}>
                        <div className="whitespace-pre-wrap">{msg.text}</div>
                      </div>
                    </div>
                  ))}

                  {/* Active response typing indicator */}
                  {chatLoading && (
                    <div className="flex items-start gap-3 justify-start">
                      <div className="p-1 rounded-full bg-blue-50 border border-blue-100 text-[#0066cc] flex-shrink-0 mt-0.5 animate-spin">
                        <RefreshCw className="w-3.5 h-3.5" />
                      </div>
                      <div className="bg-[#f5f5f7] text-[#7a7a7a] border border-[#e0e0e0] rounded-2xl rounded-tl-none p-3.5 text-xs font-light">
                        <div className="flex items-center gap-2">
                          <div className="flex gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                          </div>
                          <span>코드를 정교하게 분석 및 업데이트하고 있습니다...</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>
              )}
            </div>

            {/* Quick Action Suggestion presets */}
            {analysisResult && (
              <div className="px-5 py-2.5 bg-white border-t border-[#e0e0e0] flex flex-wrap gap-2 items-center">
                <span className="text-[9px] font-bold text-[#7a7a7a] uppercase tracking-wider">추천 요구사항:</span>
                {CHAT_PRESETS.map((preset, idx) => (
                  <button
                    key={idx}
                    id={`chat_preset_btn_${idx}`}
                    disabled={chatLoading}
                    onClick={() => sendChatMessage(preset)}
                    className="px-3 py-1.5 text-[11px] font-medium bg-[#fafafc] hover:bg-[#f5f5f7] border border-[#e0e0e0] text-[#1d1d1f] rounded-full transition cursor-pointer active:scale-[0.96] disabled:opacity-50"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}

            {/* Form Input fields */}
            <div className="p-4 bg-white border-t border-[#e0e0e0] flex items-center gap-3">
              <input
                id="chat_text_input"
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendChatMessage();
                  }
                }}
                disabled={!analysisResult || chatLoading}
                placeholder={analysisResult ? "코드를 어떻게 수정할지 AI에게 직접 입력해 지시해보세요 (예: '변수명 camelCase로 변경해줘')" : "에디터 분석 실행 후, 대화식 코드 세부 튜닝을 실행하실 수 있습니다."}
                className="flex-1 px-4 py-3 bg-[#fafafc] border border-[#e0e0e0] rounded-xl text-xs text-[#1d1d1f] placeholder-[#cccccc] focus:outline-none focus:border-[#0066cc] focus:ring-1 focus:ring-[#0066cc] transition disabled:opacity-50"
              />
              <button
                id="send_chat_btn"
                onClick={() => sendChatMessage()}
                disabled={!analysisResult || chatLoading || !userInput.trim()}
                className="p-3 bg-[#0066cc] hover:bg-[#0071e3] disabled:bg-[#0066cc]/40 text-white rounded-xl transition shadow-sm cursor-pointer"
              >
                <Send className="w-4 h-4 text-white" />
              </button>
            </div>

          </section>

        </div>
      </section>

      {/* G. Clean Core Business ROI Calculator (Extremely elegant custom tile) */}
      <section id="roi" className="bg-[#f5f5f7] py-16 border-t border-b border-[#e0e0e0]">
        <div className="max-w-4xl mx-auto px-6 text-center space-y-8">
          <div className="space-y-2">
            <span className="text-[10px] font-bold tracking-widest text-[#0066cc] uppercase block">ROI CALCULATOR</span>
            <h3 className="text-3xl font-semibold tracking-tight text-[#1d1d1f]">
              ABAP Assistant 도입 효과 검증
            </h3>
            <p className="text-xs text-[#7a7a7a] max-w-xl mx-auto leading-relaxed font-light">
              마이그레이션이 필요한 전체 레거시 ABAP 라인 수를 드래그하여, 개발 비용 절감 효과와 수동 공수 감소 시간을 직접 확인해보세요.
            </p>
          </div>

          <div className="bg-white p-6 md:p-8 rounded-2xl border border-[#e0e0e0] shadow-sm max-w-2xl mx-auto space-y-6">
            
            {/* Input Slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1d1d1f]">레거시 ABAP 코드 크기</span>
                <span className="text-base font-bold text-[#0066cc] font-mono">{legacyLines.toLocaleString()} 라인</span>
              </div>
              <input
                type="range"
                min="3000"
                max="150000"
                step="1000"
                value={legacyLines}
                onChange={(e) => setLegacyLines(Number(e.target.value))}
                className="w-full h-1 bg-[#f5f5f7] rounded-lg appearance-none cursor-pointer accent-[#0066cc]"
              />
              <div className="flex justify-between text-[10px] text-[#7a7a7a] font-mono">
                <span>3,000 LOC</span>
                <span>150,000 LOC (대규모 프로젝트)</span>
              </div>
            </div>

            {/* Calculations outputs layout */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#f5f5f7]">
              
              <div className="p-4 bg-[#fafafc] rounded-xl border border-[#e0e0e0]/40 text-left space-y-1">
                <span className="text-[10px] text-[#7a7a7a] uppercase font-bold tracking-wide flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#0066cc]" />
                  수동 전환 시간 절감
                </span>
                <p className="text-2xl font-bold text-[#1d1d1f] font-mono">{savedHours} 시간</p>
                <p className="text-[10px] text-[#7a7a7a]">수동 코드 가이드 분석 대비 75% 단축</p>
              </div>

              <div className="p-4 bg-[#fafafc] rounded-xl border border-[#e0e0e0]/40 text-left space-y-1">
                <span className="text-[10px] text-[#7a7a7a] uppercase font-bold tracking-wide flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-[#0066cc]" />
                  마이그레이션 가치 환산
                </span>
                <p className="text-2xl font-bold text-emerald-600 font-mono">약 ${costSavings}</p>
                <p className="text-[10px] text-[#7a7a7a]">엔터프라이즈 컨설팅 리소스 절감액</p>
              </div>

            </div>

            <div className="p-3 bg-blue-500/5 rounded-lg text-left border border-blue-500/10 text-[11px] text-[#7a7a7a] flex items-start gap-2">
              <Zap className="w-4 h-4 text-[#0066cc] flex-shrink-0 mt-0.5" />
              <span>
                <strong>Zero Data Retention 정책 가입:</strong> ABAP Assistant에 입력되는 모든 소스 코드는 외부 LLM의 학습 데이터로 일절 사용되거나 저장되지 않는 강력한 보안 프로토콜을 탑재하고 있습니다.
              </span>
            </div>

          </div>
        </div>
      </section>

      {/* H. Global Error Message Drawer */}
      <AnimatePresence>
        {errorMsg && (
          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            className="fixed bottom-6 right-6 z-50 bg-white border border-red-200 shadow-2xl p-5 rounded-2xl w-[90%] max-w-lg flex flex-col gap-3 text-xs text-[#1d1d1f]"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
              <div className="flex-1 space-y-1">
                <span className="font-bold text-red-600 block">오류가 감지되었습니다</span>
                <p className="text-[#1d1d1f] leading-relaxed font-normal">{errorMsg}</p>
              </div>
              <button 
                onClick={() => {
                  setErrorMsg(null);
                  setErrorDetail(null);
                  setShowErrorDetail(false);
                }}
                className="text-[#7a7a7a] hover:text-[#1d1d1f] font-semibold text-xs px-1 transition-colors"
              >
                ✕
              </button>
            </div>

            {errorDetail && (
              <div className="mt-1 border-t border-red-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowErrorDetail(!showErrorDetail)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0066cc] hover:underline"
                >
                  {showErrorDetail ? "▲ 상세 에러 로그 접기" : "▼ 상세 에러 로그 전문 펼쳐보기"}
                </button>

                <AnimatePresence>
                  {showErrorDetail && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden mt-2"
                    >
                      <div className="bg-red-50/70 border border-red-100 rounded-lg p-3 max-h-64 overflow-y-auto font-mono text-[10px] text-red-800 whitespace-pre-wrap break-all custom-scrollbar">
                        {errorDetail}
                      </div>
                      <div className="mt-1.5 text-[9px] text-slate-500 flex justify-between items-center px-1">
                        <span>💡 HTML 형식의 에러일 경우 Vercel 500 에러를 나타낼 수 있습니다.</span>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard.writeText(errorDetail)}
                          className="text-[#0066cc] hover:underline font-medium"
                        >
                          로그 복사
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* I. Parchment Detailed Footer */}
      <footer className="bg-[#f5f5f7] border-t border-[#e0e0e0] py-16 text-[#7a7a7a]">
        <div className="max-w-5xl mx-auto px-6 space-y-8">
          
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 border-b border-[#e0e0e0] pb-12">
            
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#1d1d1f] tracking-wider uppercase">S/4HANA Solutions</h4>
              <ul className="space-y-2 text-xs font-light">
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Inline DATA Declaration</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">New Object Constructors</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Open SQL Host Variables</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">CDS View Accessors</a></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#1d1d1f] tracking-wider uppercase">Clean Core Audit</h4>
              <ul className="space-y-2 text-xs font-light">
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Obsolete Code Parser</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Modification Sweeper</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Performance Loop Optimizer</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Secure Code Scanners</a></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#1d1d1f] tracking-wider uppercase">Enterprise Trust</h4>
              <ul className="space-y-2 text-xs font-light">
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Zero-Retention Security</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">PII & IP Filter Masking</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Spring AI Proxy Architecture</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Standard Compliance SLAs</a></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#1d1d1f] tracking-wider uppercase">SAP Ecosystem</h4>
              <ul className="space-y-2 text-xs font-light">
                <li><a href="#" className="hover:text-[#1d1d1f] transition">BTP Integration</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Eclipse ADT Extensions</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Spring Cloud SAP Connect</a></li>
                <li><a href="#" className="hover:text-[#1d1d1f] transition">Developer Tutorials</a></li>
              </ul>
            </div>

          </div>

          <div className="space-y-4 text-left">
            <p className="text-[11px] leading-relaxed text-[#7a7a7a] font-light max-w-4xl">
              1. ABAP Assistant is a professional developer utility designed to inspect, refactor, and modernize SAP ABAP ECC 6.0 and legacy source statements into modern S/4HANA compatible Clean Core paradigms. All code processing and structural conversions are conducted under Zero-Retention Enterprise Data standards.
            </p>
            <p className="text-[11px] leading-relaxed text-[#7a7a7a] font-light max-w-4xl">
              2. ROI estimates are derived from composite corporate client reports tracking an average modernization labor saving of 75% utilizing automated code assistant tools compared to manual conversion and code style review. True savings may vary depending on repository complexity and custom schema architectures.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[#e0e0e0] text-[10px]">
              <span>Copyright © 2026 SAP innovation Hub. All rights reserved.</span>
              <div className="flex gap-4 font-light">
                <a href="#" className="hover:text-[#1d1d1f] transition">Privacy Policy</a>
                <a href="#" className="hover:text-[#1d1d1f] transition">Terms of Use</a>
                <a href="#" className="hover:text-[#1d1d1f] transition">SAP Guidelines</a>
              </div>
            </div>
          </div>

        </div>
      </footer>

    </div>
  );
}
