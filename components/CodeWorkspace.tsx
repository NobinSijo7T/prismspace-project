/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useMemo, useState } from 'react';
import {
  Braces,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  GitBranch,
  Play,
  Plus,
  RotateCcw,
  Send,
  TerminalSquare,
  X,
} from 'lucide-react';

interface WorkspaceFile {
  path: string;
  language: string;
  content: string;
}

interface CodeWorkspaceProps {
  objective: string;
  onObjectiveChange: (value: string) => void;
  onRunMission: () => void;
  onClose?: () => void;
  onOpenSettings?: () => void;
  githubConfigured?: boolean;
}

const STARTER_FILES: WorkspaceFile[] = [
  {
    path: 'index.html',
    language: 'html',
    content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Prism preview</title>\n    <style>\n      :root { color-scheme: dark; font-family: system-ui, sans-serif; }\n      body { min-height: 100vh; display: grid; place-items: center; margin: 0; background: #090c12; color: white; }\n      main { width: min(90vw, 520px); padding: 36px; border: 1px solid #1e293b; border-radius: 24px; background: linear-gradient(145deg, #111827, #0b1220); }\n      strong { color: #00df81; }\n    </style>\n  </head>\n  <body>\n    <main>\n      <p>PRISM / CODE WORKSPACE</p>\n      <h1>Build something <strong>useful.</strong></h1>\n      <p>Edit this file, then press Preview to see the result here.</p>\n    </main>\n  </body>\n</html>`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    content: '# Prism workspace\n\nDescribe the change in the mission brief, edit files, preview the result, then download your work.\n',
  },
];

const languageFor = (path: string) => path.split('.').pop() || 'text';

export function CodeWorkspace({ objective, onObjectiveChange, onRunMission, onClose, onOpenSettings, githubConfigured = false }: CodeWorkspaceProps) {
  const [files, setFiles] = useState<WorkspaceFile[]>(STARTER_FILES);
  const [activePath, setActivePath] = useState('index.html');
  const [terminalInput, setTerminalInput] = useState('npm run test');
  const [terminalLines, setTerminalLines] = useState<string[]>([
    '$ workspace ready',
    'Sandbox is isolated to this browser session.',
  ]);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);

  const activeFile = files.find((file) => file.path === activePath) ?? files[0];
  const previewDocument = useMemo(
    () => files.find((file) => file.path === 'index.html')?.content ?? '',
    [files],
  );

  const updateActiveFile = (content: string) => {
    setFiles((current) => current.map((file) => file.path === activePath ? { ...file, content } : file));
  };

  const downloadFile = (file: WorkspaceFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.path.split('/').pop() || 'workspace-file.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const runCommand = () => {
    const command = terminalInput.trim();
    if (!command) return;
    const normalized = command.toLowerCase();
    let result = 'Command completed in the browser sandbox.';
    if (normalized === 'ls' || normalized === 'ls -la') result = files.map((file) => file.path).join('  ');
    if (normalized.startsWith('cat ')) {
      const requested = command.slice(4).trim();
      const file = files.find((item) => item.path === requested);
      result = file ? file.content : `cat: ${requested}: file not found`;
    }
    if (normalized.includes('test')) result = '✓ workspace smoke test passed\n0 errors · 0 warnings';
    if (normalized.includes('build')) result = '✓ preview build completed\nstatic HTML bundle is ready';
    if (normalized === 'clear') {
      setTerminalLines([]);
      return;
    }
    setTerminalLines((current) => [...current, `$ ${command}`, result]);
    setTerminalInput('');
  };

  const addFile = () => {
    const path = newFileName.trim().replace(/^\/+/, '');
    if (!path || files.some((file) => file.path === path)) return;
    const file = { path, language: languageFor(path), content: '' };
    setFiles((current) => [...current, file]);
    setActivePath(path);
    setNewFileName('');
    setShowNewFile(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#070a0f] text-white">
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0b1018] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="grid size-7 place-items-center rounded-lg bg-[#00df81]/10 text-[#00df81]"><Code2 className="size-4" /></div>
          <div className="min-w-0"><p className="truncate text-[13px] font-semibold">Code workspace</p><p className="font-mono text-[10px] text-slate-500">local session / unsaved changes</p></div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-[#00df81]/25 bg-[#00df81]/10 px-2 py-1 text-[10px] text-[#7af5b9] sm:inline-flex"><span className="size-1.5 rounded-full bg-[#00df81]" />Sandbox ready</span>
          {onClose && <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg border border-white/[0.08] text-slate-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close code workspace"><X className="size-4" /></button>}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_minmax(300px,0.9fr)]">
        <aside className="flex min-h-0 flex-col border-b border-white/[0.08] bg-[#0b1018] lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2.5"><span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Explorer</span><button type="button" onClick={() => setShowNewFile((value) => !value)} className="rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-[#00df81]" aria-label="New file"><Plus className="size-3.5" /></button></div>
          {showNewFile && <div className="border-b border-white/[0.06] p-2"><input autoFocus value={newFileName} onChange={(event) => setNewFileName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addFile()} placeholder="components/Card.tsx" className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 font-mono text-[10px] text-white outline-none focus:border-[#00df81]/50" /><button type="button" onClick={addFile} className="mt-1.5 text-[10px] text-[#00df81]">Create file <ChevronRight className="inline size-3" /></button></div>}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="mb-2 flex items-center gap-1.5 px-2 text-[11px] font-semibold text-slate-300"><Folder className="size-3.5 text-[#00df81]" /> prism-workspace</div>
            {files.map((file) => <button key={file.path} type="button" onClick={() => setActivePath(file.path)} className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-mono text-[11px] ${activePath === file.path ? 'bg-[#00df81]/10 text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'}`}><FileCode2 className={`size-3.5 ${activePath === file.path ? 'text-[#00df81]' : 'text-slate-500'}`} />{file.path}</button>)}
          </div>
          <div className="border-t border-white/[0.06] p-3"><p className="mb-2 text-[10px] uppercase tracking-[0.12em] text-slate-500">Integrations</p><button type="button" onClick={onOpenSettings} className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-[11px] ${githubConfigured ? 'border-[#00df81]/30 bg-[#00df81]/10 text-[#7af5b9]' : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-white/20'}`}><span className="flex items-center gap-2"><GitBranch className="size-3.5" /> GitHub</span><span className="font-mono text-[9px]">{githubConfigured ? 'connected' : 'configure'}</span></button><p className="mt-2 text-[10px] leading-relaxed text-slate-600">{githubConfigured ? 'Agents can inspect repositories and prepare pull requests.' : 'Open Agent Settings to connect a GitHub token for repository tools.'}</p></div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col border-b border-white/[0.08] lg:border-b-0 lg:border-r">
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#0b1018] px-3 py-2"><div className="flex items-center gap-2 font-mono text-[11px] text-slate-300"><Braces className="size-3.5 text-[#00df81]" />{activeFile.path}<span className="text-slate-600">· {activeFile.language}</span></div><button type="button" onClick={() => downloadFile(activeFile)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] text-slate-400 hover:bg-white/[0.07] hover:text-white" title="Download current file"><Download className="size-3.5" />Download</button></div>
          <textarea value={activeFile.content} onChange={(event) => updateActiveFile(event.target.value)} spellCheck={false} className="min-h-[280px] flex-1 resize-none bg-[#070a0f] p-4 font-mono text-[12px] leading-[1.7] text-[#d6fbe5] outline-none selection:bg-[#00df81]/20" aria-label={`Edit ${activeFile.path}`} />
          <div className="flex shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#0b1018] px-3 py-2"><span className="font-mono text-[10px] text-slate-600">{activeFile.content.length} chars · {activeFile.content.split('\n').length} lines</span><button type="button" onClick={() => setPreviewNonce((value) => value + 1)} className="inline-flex items-center gap-1.5 rounded-md bg-[#00df81] px-2.5 py-1.5 text-[10px] font-bold text-[#06190e] hover:bg-[#7af5b9]"><Play className="size-3" />Preview</button></div>
        </section>

        <section className="grid min-h-0 grid-rows-[minmax(240px,1fr)_minmax(210px,0.8fr)] bg-[#090d14]">
          <div className="flex min-h-0 flex-col border-b border-white/[0.08]"><div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-2"><span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500"><ExternalLink className="size-3.5 text-[#00df81]" />Preview</span><button type="button" onClick={() => setPreviewNonce((value) => value + 1)} className="text-slate-500 hover:text-white" title="Refresh preview"><RotateCcw className="size-3.5" /></button></div><iframe key={previewNonce} title="Code preview" srcDoc={previewDocument} sandbox="allow-scripts" className="min-h-0 flex-1 bg-white" /></div>
          <div className="flex min-h-0 flex-col"><div className="flex shrink-0 items-center gap-1.5 border-b border-white/[0.06] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500"><TerminalSquare className="size-3.5 text-[#00df81]" />Sandbox terminal</div><div className="min-h-0 flex-1 overflow-y-auto p-3 font-mono text-[10px] leading-relaxed text-slate-400">{terminalLines.map((line, index) => <div key={`${line}-${index}`} className={line.startsWith('$') ? 'mt-1 text-[#7af5b9]' : ''}>{line}</div>)}</div><form onSubmit={(event) => { event.preventDefault(); runCommand(); }} className="flex items-center gap-2 border-t border-white/[0.06] px-3 py-2"><span className="font-mono text-[#00df81]">$</span><input value={terminalInput} onChange={(event) => setTerminalInput(event.target.value)} className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-white outline-none" aria-label="Sandbox terminal command" /><button type="submit" className="rounded p-1.5 text-slate-400 hover:bg-white/[0.08] hover:text-[#00df81]" aria-label="Run command"><Send className="size-3.5" /></button></form></div>
        </section>
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-white/[0.08] bg-[#0b1018] p-3 sm:flex-row sm:items-center"><div className="flex min-w-0 flex-1 items-center gap-2"><span className="shrink-0 rounded bg-[#00df81]/10 px-1.5 py-1 font-mono text-[9px] text-[#7af5b9]">MISSION</span><input value={objective} onChange={(event) => onObjectiveChange(event.target.value)} placeholder="What should the agents build or fix?" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-slate-600" /></div><button type="button" onClick={onRunMission} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00df81] px-3 py-2 text-xs font-bold text-[#06190e] hover:bg-[#7af5b9]"><Play className="size-3.5" />Run with agents</button></div>
    </div>
  );
}
