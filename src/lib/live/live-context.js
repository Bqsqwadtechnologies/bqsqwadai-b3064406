import { createContext, useContext, useMemo, useRef, useState, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useCredits } from "@/lib/credits-context";
import { toast } from "sonner";
import { createRecognition, createSpeechStream, cancelSpeech, createVoiceMeter, MIC_CONSTRAINTS } from "@/lib/speech";
import { streamLiveResponse } from "@/lib/live/live.functions";
const LiveContext = createContext(null);
const DEFAULT_SETTINGS = {
    voiceId: "default",
    speed: 1.25,
    style: "balanced",
    language: "auto",
    captions: true,
    autoListen: true,
    interrupt: true,
};
export function LiveProvider({ children }) {
    const { profile, user } = useAuth();
    const { ensureFreeChat } = useCredits();
    const [status, setStatus] = useState("idle");
    const [session, setSession] = useState(null);
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [isMuted, setIsMuted] = useState(false);
    const [isCameraOn, setIsCameraOn] = useState(false);
    const [isScreenSharing, setIsScreenSharing] = useState(false);
    const [transcript, setTranscript] = useState([]);
    const [level, setLevel] = useState(0);
    const streamRef = useRef(null);
    const recognitionRef = useRef(null);
    const speechStreamRef = useRef(null);
    const meterCleanupRef = useRef(null);
    const endLive = useCallback(() => {
        setStatus("idle");
        setSession(null);
        setIsCameraOn(false);
        setIsScreenSharing(false);
        cancelSpeech();
        speechStreamRef.current = null;
        if (recognitionRef.current) {
            recognitionRef.current.stop();
            recognitionRef.current = null;
        }
        if (meterCleanupRef.current) {
            meterCleanupRef.current();
            meterCleanupRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        setLevel(0);
    }, []);
    const startLive = useCallback(async () => {
        if (!user) {
            toast.error("Please sign in to use Live mode.");
            return;
        }
        if (!ensureFreeChat())
            return;
        try {
            setStatus("connecting");
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: MIC_CONSTRAINTS
            });
            streamRef.current = stream;
            meterCleanupRef.current = createVoiceMeter(stream, (l) => setLevel(l));
            const recognition = createRecognition(settings.language === "auto" ? "en-US" : settings.language);
            if (!recognition) {
                throw new Error("Speech recognition not supported in this browser.");
            }
            recognition.onstart = () => setStatus("listening");
            recognition.onresult = (event) => {
                const result = event.results[event.results.length - 1];
                if (result.isFinal) {
                    const text = result[0].transcript;
                    handleUserSpeech(text);
                }
            };
            recognition.onerror = (event) => {
                console.error("Speech recognition error", event.error);
                if (event.error !== "no-speech") {
                    toast.error(`Microphone error: ${event.error}`);
                }
            };
            recognition.onend = () => {
                if (status !== "idle") {
                    recognition.start();
                }
            };
            recognitionRef.current = recognition;
            recognition.start();
            const newSession = {
                id: `live_${Date.now()}`,
                userId: user.uid,
                startedAt: new Date().toISOString(),
                status: "connected"
            };
            setSession(newSession);
            setStatus("connected");
            setTranscript([]);
            toast.success("BQ Sqwad AI Live connected.");
        }
        catch (err) {
            console.error("Failed to start Live mode", err);
            setStatus("error");
            toast.error(err instanceof Error ? err.message : "Could not connect to Live mode.");
            endLive();
        }
    }, [user, settings.language, ensureFreeChat, endLive, status]);
    const handleUserSpeech = async (text) => {
        if (!text.trim())
            return;
        setTranscript(prev => [...prev, { role: "user", text }]);
        setStatus("thinking");
        // Interrupt if AI is speaking
        if (settings.interrupt) {
            cancelSpeech();
            speechStreamRef.current = null;
        }
        try {
            const response = await streamLiveResponse({
                data: {
                    text,
                    history: transcript.map(t => ({ role: t.role, content: t.text })),
                    settings: {
                        style: settings.style,
                        language: settings.language
                    }
                }
            });
            const responseText = response.text;
            setTranscript(prev => [...prev, { role: "assistant", text: responseText }]);
            const stream = createSpeechStream({
                voiceId: settings.voiceId,
                rate: settings.speed,
            });
            speechStreamRef.current = stream;
            setStatus("speaking");
            stream.push(responseText);
            stream.end();
            await stream.finished;
            setStatus("listening");
        }
        catch (err) {
            console.error("Live AI response error", err);
            setStatus("connected");
            toast.error("Failed to get AI response.");
        }
    };
    const toggleMute = () => {
        if (streamRef.current) {
            const audioTrack = streamRef.current.getAudioTracks()[0];
            if (audioTrack) {
                audioTrack.enabled = !audioTrack.enabled;
                setIsMuted(!audioTrack.enabled);
            }
        }
    };
    const toggleCamera = async () => {
        if (isCameraOn) {
            const videoTrack = streamRef.current?.getVideoTracks()[0];
            videoTrack?.stop();
            setIsCameraOn(false);
        }
        else {
            try {
                const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
                if (streamRef.current) {
                    streamRef.current.addTrack(videoStream.getVideoTracks()[0]);
                }
                else {
                    streamRef.current = videoStream;
                }
                setIsCameraOn(true);
            }
            catch (err) {
                toast.error("Could not access camera.");
            }
        }
    };
    const toggleScreenShare = async () => {
        if (isScreenSharing) {
            setIsScreenSharing(false);
            // Logic to stop screen share
        }
        else {
            try {
                // @ts-ignore
                await navigator.mediaDevices.getDisplayMedia({ video: true });
                setIsScreenSharing(true);
            }
            catch (err) {
                toast.error("Screen sharing not supported or denied.");
            }
        }
    };
    const updateSettings = (newSettings) => {
        setSettings(prev => ({ ...prev, ...newSettings }));
    };
    const value = useMemo(() => ({
        status,
        session,
        settings,
        isMuted,
        isCameraOn,
        isScreenSharing,
        transcript,
        startLive,
        endLive,
        toggleMute,
        toggleCamera,
        toggleScreenShare,
        updateSettings,
        level
    }), [status, session, settings, isMuted, isCameraOn, isScreenSharing, transcript, level]);
    return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
export function useLive() {
    const ctx = useContext(LiveContext);
    if (!ctx)
        throw new Error("useLive must be used inside <LiveProvider>");
    return ctx;
}
