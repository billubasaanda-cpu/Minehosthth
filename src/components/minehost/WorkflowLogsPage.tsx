import React, { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Download,
  Terminal,
  FileCode2,
  Search,
} from 'lucide-react';
import { apiFetch, downloadTextFile } from '../../lib/minehostApi';
import type {
  GeneratedRepoFile,
  GitHubRepoSummary,
  ServerStatusResponse,
} from '../../types/minehost';

interface WorkflowLogsPageProps {
  connected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  statusData: ServerStatusResponse | null;
  loadingStatus: boolean;
  generatedFiles: GeneratedRepoFile[];
  onRefreshStatus: () => void;
}

interface LogsResponse {
  available: boolean;
  lines: string[];
  note: string;
}

export function WorkflowLogsPage({
  connected,
  selectedRepo,
  statusData,
  loadingStatus,
  generatedFiles,
  onRefreshStatus,
}: WorkflowLogsPageProps) {
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [logsData, setLogsData] = useState<LogsResponse | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [copiedYaml, setCopiedYaml] = useState(false);

  const runs = statusData?.runs ?? [];
  const jobs = statusData?.jobs ?? [];
  const workflowFile = useMemo(
    () => generatedFiles.find((f) => f.path === '.github/workflows/minehost-server.yml') ?? null,
    [generatedFiles],
  );

  useEffect(() => {
    if (runs.length > 0 && (selectedRunId === null || !runs.some((r) => r.id === selectedRunId))) {
      setSelectedRunId(runs[0].id);
    }
  }, [runs, selectedRunId]);

  const fetchLogsForRun = async (runId: number) => {
    if (!connected || !selectedRepo) return;
    setLoadingLogs(true);
    setLogsError(null);
    try {
      const data = await apiFetch<LogsResponse>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/runs/${runId}/logs`,
      );
      setLogsData(data);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Unable to fetch workflow logs.');
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (connected && selectedRepo && selectedRunId) {
      void fetchLogsForRun(selectedRunId);
    } else {
      setLogsData(null);
    }
  }, [connected, selectedRepo?.fullName, selectedRunId]);

  const filteredLines = useMemo(() => {
    const lines = logsData?.lines ?? [];
    const q = logSearch.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter((line) => line.toLowerCase().includes(q));
  }, [logsData, logSearch]);

  const handleCopyYaml = async () => {
    if (!workflowFile) return;
    try {
      await navigator.clipboard.writeText(workflowFile.content);
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Workflow &amp; Logs
          </h1>
          <p className="text-sm text-slate-400">
            Inspect live GitHub Actions job steps, download extracted server console logs, and review the generated workflow YAML.
          </p>
        </div>

        {connected && selectedRepo && (
          <button
            type="button"
            onClick={() => {
              onRefreshStatus();
              if (selectedRunId) void fetchLogsForRun(selectedRunId);
            }}
            disabled={loadingStatus || loadingLogs}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-800 hover:bg-slate-800/60 text-slate-200 text-xs font-medium inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus || loadingLogs ? 'animate-spin' : ''}`} />
            <span>Refresh Runs &amp; Logs</span>
          </button>
        )}
      </div>

      {/* Live Job Steps & Run History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-[#111622] border border-slate-800/90 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">Recent Workflow Runs</h2>
            <span className="text-xs font-mono text-slate-500">
              {runs.length} {runs.length === 1 ? 'run' : 'runs'}
            </span>
          </div>

          {!connected || !selectedRepo ? (
            <p className="text-sm text-slate-400 leading-relaxed py-3">
              Connect GitHub and choose a repository on the Dashboard to inspect real GitHub Actions workflow runs and step execution.
            </p>
          ) : runs.length === 0 ? (
            <p className="text-sm text-slate-400 leading-relaxed py-3">
              No <code className="font-mono text-slate-300">minehost-server.yml</code> workflow runs found yet in{' '}
              <code className="font-mono text-slate-300">{selectedRepo.fullName}</code>. Commit your files and click Start Server on the Dashboard.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {runs.map((run) => {
                const isSelected = run.id === selectedRunId;
                return (
                  <div
                    key={run.id}
                    className={`py-3 px-2.5 -mx-2.5 rounded-lg flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-slate-800/70' : 'hover:bg-slate-800/30'
                    }`}
                    onClick={() => setSelectedRunId(run.id)}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-slate-100 font-mono">
                        Run #{run.runNumber} · {run.status}
                        {run.conclusion ? ` (${run.conclusion})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono truncate">
                        {new Date(run.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <a
                      href={run.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Open run #${run.runNumber} on GitHub`}
                      className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Job Steps for Latest Run */}
          {jobs.length > 0 && (
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <h3 className="text-xs font-semibold text-slate-300">Latest Run Steps</h3>
              {jobs.map((job) => (
                <div key={job.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-200">{job.name}</span>
                    <span className="text-slate-400">{job.status}</span>
                  </div>
                  <ol className="space-y-1">
                    {job.steps.map((step) => (
                      <li
                        key={step.number}
                        className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-[#0B0F17] border border-slate-800/80"
                      >
                        <span className="text-slate-300 truncate">
                          {step.number}. {step.name}
                        </span>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            step.conclusion === 'success'
                              ? 'text-emerald-400'
                              : step.conclusion === 'failure'
                              ? 'text-red-400'
                              : step.status === 'in_progress'
                              ? 'text-amber-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {step.conclusion || step.status}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Extracted Console & Workflow Log Viewer */}
        <section className="lg:col-span-7 bg-[#111622] border border-slate-800/90 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">Server Console &amp; Workflow Logs</h2>
                <p className="text-[11px] text-slate-400 truncate">
                  {activeRun
                    ? `GitHub Actions Run #${activeRun.runNumber}`
                    : 'No workflow run selected'}
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Filter log lines"
                placeholder="Filter logs..."
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="p-4 space-y-3">
            {logsError && (
              <p role="alert" className="text-xs text-red-400">
                {logsError}
              </p>
            )}

            {logsData?.note && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>{logsData.note}</span>
                {activeRun && (
                  <a
                    href={activeRun.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>Open Live GitHub Run</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <pre className="p-4 rounded-lg bg-[#080B12] border border-slate-800/90 font-mono text-[11px] leading-relaxed text-slate-200 overflow-x-auto max-h-[420px] overflow-y-auto whitespace-pre-wrap break-words">
              {loadingLogs
                ? 'Loading workflow logs from GitHub Actions...'
                : !connected || !selectedRepo
                ? 'Connect GitHub and select a repository to load real GitHub Actions logs.\nMineHost GitHub never displays simulated or fake console output.'
                : filteredLines.length > 0
                ? filteredLines.join('\n')
                : 'No downloadable log lines available for this run yet.'}
            </pre>
          </div>
        </section>
      </div>

      {/* Full Generated GitHub Actions Workflow YAML Viewer */}
      {workflowFile && (
        <section className="bg-[#111622] border border-slate-800/90 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileCode2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white font-mono">
                  .github/workflows/minehost-server.yml
                </h2>
                <p className="text-xs text-slate-400">
                  Generated live from your Server Config &amp; Plugins — ubuntu-latest, timeout-minutes: 355 (&lt;6h hard limit).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyYaml}
                className="min-h-[36px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedYaml ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedYaml ? 'Copied YAML' : 'Copy YAML'}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('minehost-server.yml', workflowFile.content)}
                className="min-h-[36px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="p-4">
            <pre className="p-4 rounded-lg bg-[#080B12] border border-slate-800/90 font-mono text-[11px] leading-relaxed text-slate-200 overflow-x-auto max-h-[480px] overflow-y-auto whitespace-pre">
              {workflowFile.content}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
