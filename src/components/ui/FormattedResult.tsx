"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

function renderInlineFormatting(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      const inner = part.slice(2, -2);
      if (inner.includes("[CRITICAL]")) {
        return (
          <span key={idx} className="inline-flex items-center gap-1.5 font-semibold text-white">
            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-black">
              CRITICAL
            </span>
            <span>{inner.replace("[CRITICAL]", "").trim()}</span>
          </span>
        );
      }
      if (inner.includes("[HIGH]")) {
        return (
          <span key={idx} className="inline-flex items-center gap-1.5 font-semibold text-white">
            <span className="rounded border border-white/60 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">
              HIGH
            </span>
            <span>{inner.replace("[HIGH]", "").trim()}</span>
          </span>
        );
      }
      if (inner.includes("[MEDIUM]") || inner.includes("[LOW]")) {
        const tag = inner.includes("[MEDIUM]") ? "MEDIUM" : "LOW";
        return (
          <span key={idx} className="inline-flex items-center gap-1.5 font-semibold text-white">
            <span className="rounded border border-[#333333] bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-[10px] text-[#CCCCCC]">
              {tag}
            </span>
            <span>{inner.replace(`[${tag}]`, "").trim()}</span>
          </span>
        );
      }
      return (
        <strong key={idx} className="font-semibold text-white">
          {inner}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded-md border border-[#292929] bg-[#141414] px-1.5 py-0.5 font-mono text-[11px] text-[#E5E5E5]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function FormattedResult({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      elements.push(
        <pre
          key={`code-${i}`}
          className="my-2.5 overflow-x-auto rounded-lg border border-[#242424] bg-[#050505] p-3 font-mono text-xs leading-relaxed text-[#E5E5E5]"
        >
          {codeLines.join("\n")}
        </pre>
      );
      continue;
    }

    if (line.trim().startsWith("|") && lines[i + 1]?.includes("---")) {
      const headers = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(
          lines[i]
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean)
        );
        i++;
      }
      elements.push(
        <div
          key={`tbl-${i}`}
          className="my-3 overflow-x-auto rounded-lg border border-[#242424]"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#242424] bg-[#111111] text-[11px] font-medium text-[#8E8E8E]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b border-[#1C1C1C] last:border-0"
                >
                  {r.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 font-mono text-xs text-[#E5E5E5] tabular-nums"
                    >
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.startsWith("### ") || line.startsWith("## ")) {
      elements.push(
        <h4
          key={`h-${i}`}
          className="mt-1 mb-2 text-sm font-semibold tracking-tight text-white"
        >
          {line.replace(/^#{2,3}\s+/, "")}
        </h4>
      );
      i++;
      continue;
    }

    if (/^\d+\.\s+/.test(line.trim())) {
      elements.push(
        <div key={`ol-${i}`} className="my-1.5 text-xs leading-relaxed text-[#D4D4D4]">
          {renderInlineFormatting(line.trim())}
        </div>
      );
      i++;
      continue;
    }

    if (line.trim().startsWith("- ")) {
      elements.push(
        <div
          key={`ul-${i}`}
          className="ml-3 my-1 flex gap-2 text-xs leading-relaxed text-[#9A9A9A]"
        >
          <span className="text-white">•</span>
          <span>{renderInlineFormatting(line.trim().slice(2))}</span>
        </div>
      );
      i++;
      continue;
    }

    if (line.trim() !== "") {
      elements.push(
        <p key={`p-${i}`} className="my-1.5 text-xs leading-relaxed text-[#D4D4D4]">
          {renderInlineFormatting(line)}
        </p>
      );
    }
    i++;
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-0 top-0 inline-flex items-center gap-1 rounded-md border border-[#292929] bg-[#141414] px-2 py-1 text-[11px] text-[#8E8E8E] transition hover:text-white"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-white" />
            Copied
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            Copy
          </>
        )}
      </button>
      <div className="pr-16">{elements}</div>
    </div>
  );
}
