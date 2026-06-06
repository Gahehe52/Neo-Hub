import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
import { Lightbulb, Snowflake, Monitor, Zap, Factory, Mic, MicOff, Wifi, ShieldCheck, AlertTriangle } from 'lucide-react';

// KONFIGURASI MQTT
const MQTT_BROKER = 'wss://broker.emqx.io:8084/mqtt';
const MQTT_TOPIC = 'neohub/gemastik/demo_kamar_123';

function App() {
  const [role, setRole] = useState(null); // 'controller', 'lamp', 'ac', 'pc'
  const [client, setClient] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  
  // State Khusus Mode Target (Lampu/AC/PC)
  const [isTargetOn, setIsTargetOn] = useState(false);

  // State Khusus Mode "Controller"
  const [devices, setDevices] = useState([
    { id: 'lamp', name: 'Smart Bulb', isOn: false, watt: 15 },
    { id: 'ac', name: 'Air Conditioner', isOn: false, watt: 800 },
    { id: 'pc', name: 'Desktop Setup', isOn: false, watt: 450 },
  ]);
  const [emotion, setEmotion] = useState('sleep');
  const [powerUsage, setPowerUsage] = useState(0);
  const [warningLevel, setWarningLevel] = useState(0);
  const [isBlinking, setIsBlinking] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [currentTime, setCurrentTime] = useState(new Date());
  
  // State Voice Recognition
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState(false);
  const [lastCommand, setLastCommand] = useState("Tap/Klik layar 1x untuk mengaktifkan Mikrofon...");
  const faceContainerRef = useRef(null);
  const recognitionRef = useRef(null); 

  // 1. INISIALISASI MQTT
  useEffect(() => {
    if (!role) return;
    try {
      const mqttClient = mqtt.connect(MQTT_BROKER);
      mqttClient.on('connect', () => {
        setIsConnected(true);
        setClient(mqttClient);
        // Semua target (selain controller) wajib mendengarkan (subscribe)
        if (role !== 'controller') mqttClient.subscribe(MQTT_TOPIC);
      });
      
      mqttClient.on('message', (topic, message) => {
        if (topic === MQTT_TOPIC && role !== 'controller') {
          const payload = message.toString(); // Contoh payload: "lamp_ON"
          const [targetId, action] = payload.split('_'); // Memecah jadi "lamp" dan "ON"
          
          // Hanya bereaksi jika targetId cocok dengan role HP saat ini
          if (targetId === role) {
            if (action === 'ON') setIsTargetOn(true);
            if (action === 'OFF') setIsTargetOn(false);
          }
        }
      });
      return () => mqttClient.end();
    } catch (e) {
      console.error("MQTT Error:", e);
    }
  }, [role]);

  // 2. JAM DIGITAL & INISIALISASI VOICE RECOGNITION
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (role !== 'controller') return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      setMicError(true);
      setLastCommand("Browser tidak didukung. Gunakan Google Chrome.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'id-ID';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
      setMicError(false);
      setLastCommand("Mendengarkan... Katakan 'Nyalakan Lampu/AC/PC'");
    };
    
    recognition.onresult = (event) => {
      const current = event.resultIndex;
      const transcript = event.results[current][0].transcript.toLowerCase();
      setLastCommand(`Mendengar: "${transcript}"`);

      const executeCommand = (id, targetState) => {
        setDevices(prev => prev.map(dev => {
          if (dev.id === id) {
            // PUBLISH KODE SPESIFIK (Contoh: "ac_ON", "lamp_OFF")
            if (client) {
              client.publish(MQTT_TOPIC, `${id}_${targetState ? 'ON' : 'OFF'}`);
            }
            return { ...dev, isOn: targetState };
          }
          return dev;
        }));
      };

      if (transcript.includes('nyala') && transcript.includes('lampu')) {
        executeCommand('lamp', true);
      } else if (transcript.includes('mati') && transcript.includes('lampu')) {
        executeCommand('lamp', false);
      } else if (transcript.includes('nyala') && transcript.includes('ac')) {
        executeCommand('ac', true); 
      } else if (transcript.includes('mati') && transcript.includes('ac')) {
        executeCommand('ac', false);
      } else if (transcript.includes('nyala') && (transcript.includes('pc') || transcript.includes('komputer'))) {
        executeCommand('pc', true); 
      } else if (transcript.includes('mati') && (transcript.includes('pc') || transcript.includes('komputer'))) {
        executeCommand('pc', false);
      }
    };

    recognition.onerror = (e) => {
      if (e.error === 'not-allowed') {
        setMicError(true);
        setIsListening(false);
        setLastCommand("Izin Mikrofon Ditolak. Izinkan di pengaturan Chrome.");
      }
    };

    recognition.onend = () => {
      if (!micError) {
         try { recognition.start(); } catch(e) {}
      }
    };

    recognitionRef.current = recognition;

    return () => {
      try { recognition.stop(); } catch(e) {}
    };
  }, [role, client, micError]);

  const startMicManually = () => {
    if (recognitionRef.current && !isListening) {
      try { recognitionRef.current.start(); } catch (err) {}
    }
  };

  // 3. LOGIKA EMOSI & ENERGI
  useEffect(() => {
    if (role !== 'controller') return;
    const totalWatt = devices.reduce((sum, dev) => dev.isOn ? sum + dev.watt : sum, 0);
    setPowerUsage(totalWatt);

    let interval = null;
    if (totalWatt > 0) {
      if (warningLevel === 0 && totalWatt < 500) setEmotion('neutral');
      if (warningLevel === 0 && totalWatt >= 500) setEmotion('surprised');

      interval = setInterval(() => {
        setWarningLevel(prev => {
          const increment = totalWatt > 800 ? 10 : (totalWatt > 400 ? 5 : 2);
          const nextVal = prev + increment;
          return nextVal > 100 ? 100 : nextVal;
        });
      }, 1000);
    } else {
      setEmotion('sleep');
      setWarningLevel(prev => (prev > 0 ? prev - 15 : 0));
      clearInterval(interval);
    }

    if (warningLevel >= 80) setEmotion('angry');
    else if (warningLevel >= 50) setEmotion('sad');

    return () => clearInterval(interval);
  }, [devices, warningLevel, role]);

  useEffect(() => {
    if (role !== 'controller' || emotion === 'sleep') return;
    const blinkLogic = () => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 250);
      const nextBlink = Math.random() * 4000 + 1500;
      blinkTimeout = setTimeout(blinkLogic, nextBlink);
    };
    let blinkTimeout = setTimeout(blinkLogic, 2000);
    return () => clearTimeout(blinkTimeout);
  }, [emotion, role]);

  const handleMouseMove = (e) => {
    if (emotion === 'sleep' || !faceContainerRef.current) return;
    const rect = faceContainerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const moveX = (e.clientX - centerX) / 20;
    const moveY = (e.clientY - centerY) / 20;
    setMousePos({ x: Math.max(-20, Math.min(20, moveX)), y: Math.max(-15, Math.min(15, moveY)) });
  };
  const handleMouseLeave = () => setMousePos({ x: 0, y: 0 });

  // ==========================================
  // HALAMAN 1: PILIH PERAN (4 OPSI SEKARANG)
  // ==========================================
  if (!role) {
    return (
      <div className="min-h-screen bg-[#06090e] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-sky-500/10 blur-[120px] rounded-full pointer-events-none"></div>
        
        <div className="text-center mb-10 relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 mb-4 backdrop-blur-md">
            <Wifi size={14} className="text-lime-400" />
            <span className="text-xs font-semibold tracking-widest text-slate-300">DEVICE SELECTOR</span>
          </div>
          <h1 className="text-4xl font-black mb-2 tracking-tight">NEO-HUB <span className="text-sky-400">CONNECT</span></h1>
          <p className="text-slate-400">Pilih identitas untuk perangkat ini</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 w-full max-w-5xl relative z-10">
          {/* Opsi 1: Controller */}
          <button onClick={() => setRole('controller')} className="bg-white/5 hover:bg-white/10 border border-white/10 p-6 rounded-3xl transition-all group text-left flex flex-col">
            <div className="bg-emerald-500/20 text-emerald-400 w-14 h-14 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform"><Mic size={28} /></div>
            <h2 className="text-xl font-bold mb-2">Smart Hub</h2>
            <p className="text-slate-400 text-xs flex-1">Layar Utama (Laptop). Face AI + Voice Command.</p>
          </button>

          {/* Opsi 2: Smart Lamp */}
          <button onClick={() => setRole('lamp')} className="bg-white/5 hover:bg-white/10 border border-white/10 p-6 rounded-3xl transition-all group text-left flex flex-col">
            <div className="bg-yellow-500/20 text-yellow-400 w-14 h-14 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform"><Lightbulb size={28} /></div>
            <h2 className="text-xl font-bold mb-2">Smart Lamp</h2>
            <p className="text-slate-400 text-xs flex-1">Target HP 1. Disimulasikan sebagai Lampu Kamar.</p>
          </button>

          {/* Opsi 3: Smart AC */}
          <button onClick={() => setRole('ac')} className="bg-white/5 hover:bg-white/10 border border-white/10 p-6 rounded-3xl transition-all group text-left flex flex-col">
            <div className="bg-cyan-500/20 text-cyan-400 w-14 h-14 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform"><Snowflake size={28} /></div>
            <h2 className="text-xl font-bold mb-2">Smart AC</h2>
            <p className="text-slate-400 text-xs flex-1">Target HP 2. Disimulasikan sebagai AC Pintar.</p>
          </button>

          {/* Opsi 4: Smart PC */}
          <button onClick={() => setRole('pc')} className="bg-white/5 hover:bg-white/10 border border-white/10 p-6 rounded-3xl transition-all group text-left flex flex-col">
            <div className="bg-purple-500/20 text-purple-400 w-14 h-14 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform"><Monitor size={28} /></div>
            <h2 className="text-xl font-bold mb-2">Smart PC</h2>
            <p className="text-slate-400 text-xs flex-1">Target HP 3. Disimulasikan sebagai Komputer Meja.</p>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // HALAMAN 2: MODE TARGET DEVICE (Dinamic untuk Lampu/AC/PC)
  // ==========================================
  if (role === 'lamp' || role === 'ac' || role === 'pc') {
    // Konfigurasi Visual berdasarkan jenis perangkat
    const targetConfigs = {
      lamp: { name: 'SMART LAMP', icon: Lightbulb, onColor: 'text-yellow-500', offColor: 'text-yellow-900', bg: 'bg-yellow-100', glow: 'bg-yellow-300/50', shadow: 'drop-shadow-[0_0_40px_rgba(234,179,8,1)]' },
      ac: { name: 'SMART AC', icon: Snowflake, onColor: 'text-cyan-500', offColor: 'text-cyan-900', bg: 'bg-cyan-50', glow: 'bg-cyan-300/50', shadow: 'drop-shadow-[0_0_40px_rgba(6,182,212,1)]' },
      pc: { name: 'DESKTOP PC', icon: Monitor, onColor: 'text-purple-500', offColor: 'text-purple-900', bg: 'bg-purple-100', glow: 'bg-purple-300/50', shadow: 'drop-shadow-[0_0_40px_rgba(168,85,247,1)]' }
    };

    const config = targetConfigs[role];
    const TargetIcon = config.icon;

    return (
      <div className={`min-h-screen transition-colors duration-1000 flex flex-col items-center justify-center p-6 relative ${isTargetOn ? config.bg : 'bg-[#06090e]'}`}>
        
        {/* Indikator Jaringan di Pojok Kiri */}
        <div className={`absolute top-6 left-6 flex items-center gap-2 px-4 py-2 rounded-full backdrop-blur-md border transition-colors duration-1000 ${isTargetOn ? 'bg-black/5 border-black/10' : 'bg-white/5 border-white/10'}`}>
          <Wifi size={16} className={isConnected ? (isTargetOn ? 'text-emerald-600' : 'text-emerald-400') : 'text-slate-500'} />
          <span className={`text-xs font-semibold tracking-wider ${isTargetOn ? 'text-slate-800' : 'text-slate-300'}`}>{isConnected ? 'MQTT LINK ACTIVE' : 'CONNECTING...'}</span>
        </div>

        {/* Efek Lingkaran Glow saat Menyala */}
        <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ${isTargetOn ? `w-[80vw] h-[80vw] ${config.glow} blur-[100px] rounded-full scale-100 opacity-100` : 'w-0 h-0 scale-0 opacity-0'}`}></div>
        
        <div className="relative z-10 flex flex-col items-center">
          {/* Ikon Perangkat */}
          <div className={`transition-all duration-1000 ${isTargetOn ? `${config.onColor} ${config.shadow} scale-110` : 'text-slate-700 scale-100'}`}>
            <TargetIcon size={120} strokeWidth={isTargetOn ? 2 : 1} />
          </div>
          
          {/* Teks Status */}
          <h1 className={`mt-8 text-4xl md:text-5xl font-black tracking-tight transition-colors duration-1000 ${isTargetOn ? 'text-slate-900' : 'text-slate-600'}`}>
            {isTargetOn ? `${config.name} ON` : `${config.name} OFF`}
          </h1>
          <p className={`mt-3 font-mono text-sm uppercase tracking-widest transition-colors duration-1000 ${isTargetOn ? config.offColor : 'text-slate-500'}`}>
            {isTargetOn ? 'Active & Consuming Power' : 'Standby Mode'}
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // HALAMAN 3: MODE CONTROLLER (FULL SCREEN)
  // ==========================================
  const projectedCO2 = ((powerUsage / 1000) * 24 * 30 * 0.85).toFixed(1); 
  const getFluidFace = () => {
    let eyes = { width: 28, height: 48, borderRadius: '50%', rotate: '0deg', y: 0 };
    let mouth = { width: 44, height: 24, borderRadius: '0 0 50px 50px', borderWidth: '0 0 6px 0', borderTop: 'none', y: 16 };
    let theme = { color: '#38bdf8', glow: 'rgba(56,189,248,0.3)', status: 'Voice Active' };

    switch(emotion) {
      case 'sleep':
        eyes = { width: 36, height: 6, borderRadius: '20px', rotate: '0deg', y: 0 };
        mouth = { width: 12, height: 12, borderRadius: '50%', borderWidth: '4px', borderTop: '4px', y: 24, opacity: 0.4 };
        theme = { color: '#a3e635', glow: 'rgba(163,230,53,0.2)', status: 'Eco Standby' };
        break;
      case 'surprised':
        eyes = { width: 36, height: 56, borderRadius: '50%', rotate: '0deg', y: -4 };
        mouth = { width: 28, height: 28, borderRadius: '50%', borderWidth: '6px', borderTop: '6px', y: 16 };
        theme = { color: '#facc15', glow: 'rgba(250,204,21,0.3)', status: 'High Usage' };
        break;
      case 'sad':
        eyes = { width: 32, height: 40, borderRadius: '50% 50% 10px 10px', rotate: '15deg', y: 4 };
        mouth = { width: 44, height: 20, borderRadius: '50px 50px 0 0', borderWidth: '6px 0 0 0', borderTop: '6px solid', y: 24 };
        theme = { color: '#fb923c', glow: 'rgba(251,146,60,0.4)', status: 'Draining...' };
        break;
      case 'angry':
        eyes = { width: 40, height: 20, borderRadius: '4px', rotate: '12deg', y: 8 };
        mouth = { width: 50, height: 6, borderRadius: '20px', borderWidth: '6px', borderTop: '6px', y: 32 };
        theme = { color: '#ef4444', glow: 'rgba(239,68,68,0.6)', status: 'CRITICAL WASTE!' };
        break;
      default: break;
    }
    return { eyes, mouth, theme };
  };

  const fluid = getFluidFace();

  return (
    <div 
      onClick={startMicManually} 
      ref={faceContainerRef} 
      onMouseMove={handleMouseMove} 
      onMouseLeave={handleMouseLeave} 
      className="h-screen w-screen bg-[#030303] text-white overflow-hidden relative cursor-crosshair flex flex-col"
    >
      <style>{`
        .fluid-spring { transition: all 0.8s cubic-bezier(0.34, 1.56, 0.64, 1); }
        .blink-smooth { transition: transform 0.25s cubic-bezier(0.4, 0.0, 0.2, 1); }
        .color-fade { transition: background-color 0.8s ease, color 0.8s ease, border-color 0.8s ease, box-shadow 0.8s ease, text-shadow 0.8s ease; }
      `}</style>

      <div className="absolute top-1/2 left-1/2 w-[80vw] h-[80vw] rounded-full blur-[200px] opacity-20 mix-blend-screen pointer-events-none color-fade" style={{ backgroundColor: fluid.theme.color, transform: 'translate(-50%, -50%)' }}></div>
      <div className="absolute inset-0 shadow-[inset_0_0_100px_rgba(0,0,0,0.9)] pointer-events-none z-20"></div>

      {/* TOP SECTION: Jam */}
      <div className="w-full p-8 flex justify-between items-start z-30 relative">
        <div className="flex flex-col gap-2 opacity-60">
          <div className="flex items-center gap-2"><ShieldCheck size={18} className="text-emerald-500" /><span className="text-[10px] font-mono tracking-widest uppercase text-emerald-500">Edge Hub</span></div>
          <div className="flex items-center gap-2"><Wifi size={14} className={isConnected ? 'text-blue-400' : 'text-slate-600'} /><span className="text-[10px] font-mono tracking-widest text-slate-400">{isConnected ? 'Link Active' : 'Offline'}</span></div>
        </div>
        
        <div className="text-6xl md:text-8xl font-black font-mono tracking-tighter color-fade" style={{ color: fluid.theme.color, textShadow: `0 0 40px ${fluid.theme.glow}`, opacity: emotion === 'sleep' ? 0.3 : 0.8 }}>
          {currentTime.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
        </div>
        <div className="w-24"></div>
      </div>

      {/* CENTER SECTION: Wajah */}
      <div className="flex-1 flex flex-col items-center justify-center z-10" style={{ transform: `translate(${mousePos.x}px, ${mousePos.y}px) scale(1.5)`, transition: 'transform 0.1s ease-out' }}>
        <div className="flex gap-12">
          <div className="fluid-spring flex items-center justify-center" style={{ width: `${fluid.eyes.width}px`, height: `${fluid.eyes.height}px`, transform: `rotate(${fluid.eyes.rotate}) translateY(${fluid.eyes.y}px)` }}>
            <div className="bg-current color-fade blink-smooth w-full h-full shadow-2xl" style={{ color: fluid.theme.color, borderRadius: fluid.eyes.borderRadius, transform: `scaleY(${isBlinking && emotion !== 'sleep' ? 0.05 : 1})`, transformOrigin: 'center', boxShadow: `0 0 30px ${fluid.theme.glow}` }}></div>
          </div>
          <div className="fluid-spring flex items-center justify-center" style={{ width: `${fluid.eyes.width}px`, height: `${fluid.eyes.height}px`, transform: `rotate(-${fluid.eyes.rotate}) translateY(${fluid.eyes.y}px)` }}>
             <div className="bg-current color-fade blink-smooth w-full h-full shadow-2xl" style={{ color: fluid.theme.color, borderRadius: fluid.eyes.borderRadius, transform: `scaleY(${isBlinking && emotion !== 'sleep' ? 0.05 : 1})`, transformOrigin: 'center', boxShadow: `0 0 30px ${fluid.theme.glow}` }}></div>
          </div>
        </div>
        <div className="border-current fluid-spring color-fade" style={{ color: fluid.theme.color, width: `${fluid.mouth.width}px`, height: `${fluid.mouth.height}px`, borderRadius: fluid.mouth.borderRadius, borderWidth: fluid.mouth.borderWidth, borderTop: fluid.mouth.borderTop, opacity: fluid.mouth.opacity || 1, transform: `translateY(${fluid.mouth.y}px)`, backgroundColor: emotion === 'sleep' || emotion === 'surprised' || emotion === 'angry' ? 'currentColor' : 'transparent', boxShadow: emotion === 'sleep' ? 'none' : `0 20px 30px -10px ${fluid.theme.glow}` }}></div>
      </div>

      {/* BOTTOM SECTION: Metrik Energi & Voice */}
      <div className="w-full p-10 flex justify-between items-end z-30 relative">
        <div className="bg-white/[0.03] backdrop-blur-md border border-white/5 p-4 rounded-3xl flex items-center gap-6">
          <div>
            <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.2em] font-semibold text-slate-500 mb-1"><Zap size={10} className="text-yellow-400" /> Beban Listrik</span>
            <div className="font-mono text-xl"><span className="text-white font-bold">{powerUsage}</span><span className="text-slate-500 text-xs">W</span></div>
          </div>
          <div className="w-px h-8 bg-white/10"></div>
          <div>
            <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.2em] font-semibold text-slate-500 mb-1"><Factory size={10} className={warningLevel > 50 ? 'text-red-400' : 'text-emerald-400'} /> Est. Karbon</span>
            <div className="font-mono text-xl"><span className={`font-bold color-fade`} style={{ color: warningLevel > 50 ? '#ef4444' : fluid.theme.color }}>{projectedCO2}</span><span className="text-slate-500 text-xs">kg/bln</span></div>
          </div>
        </div>

        {/* Indikator Mikrofon */}
        <div className="absolute left-1/2 -translate-x-1/2 bottom-10 flex flex-col items-center">
          <div className={`p-4 rounded-full mb-3 color-fade transition-all duration-300 ${micError ? 'bg-red-500/20' : isListening ? 'bg-white/10 scale-110 shadow-[0_0_30px_rgba(255,255,255,0.2)]' : 'bg-transparent border border-white/10'}`}>
            {micError ? <MicOff size={24} className="text-red-400" /> : <Mic size={24} className={isListening ? 'text-white animate-pulse' : 'text-slate-400'} />}
          </div>
          <p className={`text-[11px] font-mono tracking-widest text-center uppercase ${micError ? 'text-red-400 font-bold' : 'text-slate-400'}`}>{lastCommand}</p>
        </div>

        <div className="text-right flex flex-col items-end">
           <AlertTriangle size={24} className={`mb-2 color-fade ${warningLevel > 80 ? 'opacity-100 animate-bounce' : 'opacity-0'}`} style={{ color: fluid.theme.color }} />
           <div className="text-[10px] uppercase tracking-[0.2em] font-semibold text-slate-500">Eco Status</div>
           <div className="font-mono text-sm tracking-widest color-fade" style={{ color: fluid.theme.color }}>{warningLevel}% Wasted</div>
        </div>
      </div>
    </div>
  );
}

export default App;