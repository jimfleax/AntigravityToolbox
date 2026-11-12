import React from 'react';

export default function App() {
  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20">
            A
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">Antigravity Conversations</h1>
            <p className="text-xs text-slate-400">Cross-project Agent Session Manager</p>
          </div>
        </div>
        <div className="text-xs text-slate-400 border border-slate-800 rounded-md px-3 py-1.5 bg-slate-900">
          Environment: Ready
        </div>
      </header>
      <main className="flex-1 p-6 flex items-center justify-center">
        <div className="text-center max-w-md">
          <h2 className="text-xl font-medium text-slate-200 mb-2">Workspace Initialized</h2>
          <p className="text-sm text-slate-400 mb-6">
            Backend storage access and phase planning is currently underway.
          </p>
        </div>
      </main>
    </div>
  );
}
