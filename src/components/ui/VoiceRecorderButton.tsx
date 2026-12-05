"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Loader2, Mic, Square } from "lucide-react";

interface VoiceRecorderButtonProps {
  onTranscript: (text: string, audioUrl?: string) => void;
  onError?: (msg: string) => void;
}

export function VoiceRecorderButton({
  onTranscript,
  onError,
}: VoiceRecorderButtonProps) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!recording) {
      setSeconds(0);
      return;
    }
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const localAudioUrl = URL.createObjectURL(blob);

        if (blob.size < 200) return;

        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("audio", blob, "voice-brief.webm");
          const res = await fetch("/api/concierge/transcribe", {
            method: "POST",
            body: fd,
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(
              data.error || "Could not transcribe voice recording"
            );
          }
          onTranscript(data.transcript, localAudioUrl);
        } catch (err) {
          onError?.(
            err instanceof Error ? err.message : "Voice transcription failed"
          );
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      onError?.("Microphone permission denied or unavailable in this browser.");
    }
  }

  function stopRecording() {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  if (transcribing) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2E2E] bg-[#141414] px-3 py-1.5 text-xs text-white">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>Transcribing…</span>
      </span>
    );
  }

  if (recording) {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={stopRecording}
        className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-black"
      >
        <span className="flex items-center gap-0.5">
          {[0, 1, 2, 3].map((bar) => (
            <motion.span
              key={bar}
              animate={{ height: ["4px", "12px", "5px"] }}
              transition={{
                repeat: Infinity,
                duration: 0.65,
                delay: bar * 0.12,
              }}
              className="w-0.5 rounded-full bg-black"
            />
          ))}
        </span>
        <span className="font-mono tabular-nums">
          0:{String(seconds).padStart(2, "0")}
        </span>
        <Square className="h-3 w-3 fill-black" />
      </motion.button>
    );
  }

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.96 }}
      onClick={startRecording}
      title="Record voice brief"
      className="inline-flex items-center gap-1.5 rounded-xl border border-[#2B2B2B] bg-[#141414] px-3 py-1.5 text-xs font-medium text-[#D4D4D4] transition hover:border-white/50 hover:text-white"
    >
      <Mic className="h-3.5 w-3.5" />
      <span>Voice Brief</span>
    </motion.button>
  );
}
