"use client";

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUp, Check, Folder, FolderOpen, Loader2, X } from 'lucide-react';
import { SPRING_TRANSITION, TopEdgeHighlight } from './Primitives';
import { Button } from './ui';

interface BrowseData {
  currentPath: string;
  parentPath: string | null;
  directories: Array<{ name: string; path: string }>;
  fileCount: number;
  quickPaths: Array<{ label: string; path: string }>;
}

export function FolderPickerModal({
  title,
  subtitle,
  initialPath,
  confirmLabel = 'Select This Folder',
  onSelect,
  onClose
}: {
  title: string;
  subtitle?: string;
  initialPath?: string;
  confirmLabel?: string;
  onSelect: (folderPath: string) => void;
  onClose: () => void;
}) {
  const [data, setData] = useState<BrowseData | null>(null);
  const [pathInput, setPathInput] = useState(initialPath ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDir = async (target?: string) => {
    setLoading(true);
    setError('');
    try {
      const qs = target ? `?path=${encodeURIComponent(target)}` : '';
      const res = await fetch(`/api/fs/browse${qs}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not open folder');
      setData(json as BrowseData);
      setPathInput((json as BrowseData).currentPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDir(initialPath);
  }, [initialPath]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      data-lenis-prevent
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/55 p-3 backdrop-blur-sm sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={SPRING_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] shadow-2xl"
      >
        <TopEdgeHighlight />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#DFD7C7] bg-[#F3EFE6] px-5 py-4">
          <div className="min-w-0">
            <h3 className="font-display text-xl font-bold text-[#1F1C18]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#5F574C]">{subtitle}</p>}
          </div>
          <Button variant="ghost" size="xs" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Quick Paths + Manual Path Bar */}
        <div className="shrink-0 space-y-2.5 border-b border-[#DFD7C7] bg-[#FAF7F2] px-5 py-3">
          {data?.quickPaths && data.quickPaths.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {data.quickPaths.map((qp) => (
                <button
                  key={qp.path}
                  type="button"
                  onClick={() => void loadDir(qp.path)}
                  className="rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] px-2.5 py-1 font-mono text-[11px] font-medium text-[#5F574C] hover:border-[#D95D39]/50 hover:text-[#1F1C18] transition-colors cursor-pointer"
                >
                  {qp.label}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadDir(pathInput);
            }}
            className="flex items-center gap-2"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!data?.parentPath || loading}
              onClick={() => data?.parentPath && void loadDir(data.parentPath)}
              title="Go up one folder"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <input
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="/path/to/local/folder"
              className="h-8 min-w-0 flex-1 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
            />
            <Button type="submit" variant="outline" size="sm">
              Open
            </Button>
          </form>
        </div>

        {/* Subdirectory List */}
        <div data-lenis-prevent className="min-h-[220px] flex-1 overflow-y-auto px-5 py-3">
          {error && (
            <div className="mb-3 rounded-xl border border-[#D95D39]/40 bg-[#D95D39]/10 px-3 py-2 text-xs text-[#A93C1E]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex h-40 items-center justify-center gap-2 text-xs text-[#867C6E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#D95D39]" />
              <span>Reading local folders...</span>
            </div>
          ) : data && data.directories.length > 0 ? (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {data.directories.map((dir) => (
                <button
                  key={dir.path}
                  type="button"
                  onClick={() => void loadDir(dir.path)}
                  className="flex items-center gap-2.5 rounded-xl border border-[#EAE3D5] bg-[#FCFBF8] px-3 py-2.5 text-left text-xs font-medium text-[#1F1C18] hover:border-[#D95D39]/60 hover:bg-[#F3EFE6] transition-colors cursor-pointer"
                >
                  <Folder className="h-4 w-4 shrink-0 text-[#D95D39]" />
                  <span className="truncate">{dir.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex h-40 flex-col items-center justify-center text-center text-xs text-[#867C6E]">
              <FolderOpen className="mb-2 h-6 w-6 opacity-60" />
              <p>No subfolders here ({data?.fileCount ?? 0} files in this folder).</p>
              <p className="mt-1 text-[11px]">Click below to select this folder.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#DFD7C7] bg-[#F3EFE6] px-5 py-3.5">
          <div className="min-w-0 flex-1 font-mono text-[11px] text-[#5F574C]">
            <span className="block truncate" title={data?.currentPath ?? pathInput}>
              {data?.currentPath ?? pathInput}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="accent"
              size="sm"
              onClick={() => {
                const chosen = (pathInput.trim() || data?.currentPath || '').trim();
                if (chosen) onSelect(chosen);
              }}
              className="gap-1.5 font-semibold"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{confirmLabel}</span>
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
