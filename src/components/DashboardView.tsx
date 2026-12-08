import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Clock,
  Edit3,
  History,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  PlusCircle,
  Send,
  Sparkles,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import { BOTANICAL_SPECIES } from '../data/botanicalSpecies';
import { getTodayDateKey } from '../data/defaultRoadmap';
import {
  ChatBubble,
  FeedbackEntry,
  RoadmapConfig,
  RoadmapTask,
  TaskKind,
  TaskTab,
  UserProfile,
} from '../types';

interface DashboardViewProps {
  user: UserProfile | null;
  config: RoadmapConfig;
  tasks: RoadmapTask[];
  feedbackHistory: FeedbackEntry[];
  selectedDateKey: string;
  todayDateKey?: string;
  hasApiKey?: boolean;
  generatingDailyTasks?: boolean;
  onGenerateDailyTasks?: () => void;
  onOpenApiKeyModal?: () => void;
  onSelectDateKey: (dateKey: string) => void;
  onToggleTask: (taskId: string) => void;
  onAddManualTask: (input: {
    kind: TaskKind;
    dateKey: string;
    timeLabel: string;
    title: string;
    durationMins: number;
    tag: string;
    resourceType: string;
  }) => void;
  onUpdateManualTask: (
    taskId: string,
    updates: { title: string; timeLabel: string; durationMins: number }
  ) => void;
  onDeleteTask: (taskId: string) => void;
  onApplyAiFeedback: (feedbackText: string) => Promise<{
    reply: string;
    durationMs: number;
    usedLocalFallback?: boolean;
  } | null>;
  onCopyAgenda: () => void;
  onOpenBuilder: () => void;
  onOpenSera: () => void;
}

const MONTH_NAMES_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: y || 2026,
    month: (m ? m - 1 : 11),
    day: d || 1,
  };
}

function toDateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  config,
  tasks,
  feedbackHistory,
  selectedDateKey,
  todayDateKey,
  hasApiKey = true,
  generatingDailyTasks = false,
  onGenerateDailyTasks,
  onOpenApiKeyModal,
  onSelectDateKey,
  onToggleTask,
  onAddManualTask,
  onUpdateManualTask,
  onDeleteTask,
  onApplyAiFeedback,
  onCopyAgenda,
  onOpenBuilder,
  onOpenSera,
}) => {
  const effectiveTodayDateKey = todayDateKey || getTodayDateKey();
  const [activeTab, setActiveTab] = useState<TaskTab>('daily');
  const selectedParts = parseDateKey(selectedDateKey);
  const [calYear, setCalYear] = useState(selectedParts.year);
  const [calMonth, setCalMonth] = useState(selectedParts.month);

  useEffect(() => {
    const parts = parseDateKey(selectedDateKey);
    setCalYear(parts.year);
    setCalMonth(parts.month);
  }, [selectedDateKey]);

  // Manuel görev ekleme formu
  const [showAddTaskForm, setShowAddTaskForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTimeLabel, setNewTimeLabel] = useState('');
  const [newDurationMins, setNewDurationMins] = useState(30);
  const [newResourceType, setNewResourceType] = useState('Doküman');

  // Manuel zaman bloğu ekleme formu
  const [showAddTimelineForm, setShowAddTimelineForm] = useState(false);
  const [tlTime, setTlTime] = useState('18:00');
  const [tlTitle, setTlTitle] = useState('');
  const [tlDurationMins, setTlDurationMins] = useState(40);
  const [tlTag, setTlTag] = useState('Odak');

  // Satır içi düzenleme (Edit)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTimeLabel, setEditTimeLabel] = useState('');
  const [editDurationMins, setEditDurationMins] = useState(30);

  // AI Revize & Geri Bildirim Çekmecesi
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [feedbackInput, setFeedbackInput] = useState('');
  const [revising, setRevising] = useState(false);
  const [showAllFeedbackLog, setShowAllFeedbackLog] = useState(false);
  const [dismissedFeedbackBannerId, setDismissedFeedbackBannerId] = useState<string | null>(null);
  const [chatBubbles, setChatBubbles] = useState<ChatBubble[]>([
    {
      id: 'welcome-ai',
      role: 'ai',
      text: 'Merhaba! Planın hakkında geri bildirim verdiğinde değişiklikler hem burada açıklanır hem de programında doğrudan işaretlenir.',
    },
  ]);

  const activePlant = BOTANICAL_SPECIES[config.activePlantIndex] || BOTANICAL_SPECIES[0];

  const dailyTasks = useMemo(
    () => tasks.filter((t) => t.kind === 'daily' && t.dateKey === selectedDateKey),
    [tasks, selectedDateKey]
  );
  const weeklyTasks = useMemo(
    () => tasks.filter((t) => t.kind === 'weekly'),
    [tasks]
  );
  const carriedOverDailyTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.kind === 'daily' && !t.done)
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    [tasks]
  );
  const weeklyTabTasks = useMemo(
    () => [...weeklyTasks, ...carriedOverDailyTasks],
    [weeklyTasks, carriedOverDailyTasks]
  );
  const resourceTasks = useMemo(
    () => tasks.filter((t) => t.kind === 'resource'),
    [tasks]
  );
  const timelineBlocks = useMemo(
    () => tasks.filter((t) => t.kind === 'timeline' && t.dateKey === selectedDateKey),
    [tasks, selectedDateKey]
  );

  const visibleItems =
    activeTab === 'daily'
      ? dailyTasks
      : activeTab === 'weekly'
      ? weeklyTabTasks
      : resourceTasks;

  const completedInTab = visibleItems.filter((i) => i.done).length;
  const maxMins = Math.max(...config.weeklyChartMinutes.map((d) => d.mins), 100);
  const avgMins = Math.round(
    config.weeklyChartMinutes.reduce((sum, d) => sum + d.mins, 0) /
      config.weeklyChartMinutes.length
  );

  const latestFeedback = feedbackHistory[0] || null;
  const showFeedbackBanner =
    latestFeedback && latestFeedback.id !== dismissedFeedbackBannerId;

  const firstName =
    (user?.displayName || 'Öğrenci').split(' ').filter(Boolean)[0] || 'Öğrenci';

  // Takvim günlerini hesapla
  const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay();
  const startOffset = (firstDayOfMonth + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calYear, calMonth, 0).getDate();

  const daysWithTasks = useMemo(() => {
    const set = new Set<string>();
    tasks.forEach((t) => {
      if (t.dateKey !== 'general') set.add(t.dateKey);
    });
    return set;
  }, [tasks]);

  const changeMonth = (delta: number) => {
    let nextMonth = calMonth + delta;
    let nextYear = calYear;
    if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    } else if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    }
    setCalMonth(nextMonth);
    setCalYear(nextYear);
  };

  const handleManualTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) return;

    const kind: TaskKind =
      activeTab === 'daily' ? 'daily' : activeTab === 'weekly' ? 'weekly' : 'resource';
    const timeLabel =
      kind === 'resource'
        ? newResourceType
        : kind === 'weekly'
        ? 'Haftalık'
        : 'Günlük';

    onAddManualTask({
      kind,
      dateKey: kind === 'daily' ? selectedDateKey : 'general',
      timeLabel,
      title: cleanTitle,
      durationMins:
        kind === 'weekly' ? 30 : Math.max(5, Number(newDurationMins) || 30),
      tag: kind === 'resource' ? newResourceType : 'Manuel',
      resourceType:
        kind === 'resource'
          ? newResourceType
          : kind === 'weekly'
          ? 'Haftalık'
          : 'Görev',
    });

    setNewTitle('');
    setNewTimeLabel('');
    setNewDurationMins(30);
    setShowAddTaskForm(false);
  };

  const handleManualTimelineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = tlTitle.trim();
    if (!cleanTitle) return;

    onAddManualTask({
      kind: 'timeline',
      dateKey: selectedDateKey,
      timeLabel: tlTime.trim() || '18:00',
      title: cleanTitle,
      durationMins: Math.max(5, Number(tlDurationMins) || 40),
      tag: tlTag.trim() || 'Manuel',
      resourceType: 'Blok',
    });

    setTlTitle('');
    setTlDurationMins(40);
    setShowAddTimelineForm(false);
  };

  const startEditTask = (task: RoadmapTask) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditTimeLabel(task.timeLabel);
    setEditDurationMins(task.durationMins);
  };

  const saveEditTask = (taskId: string) => {
    if (!editTitle.trim()) return;
    const existing = tasks.find((t) => t.id === taskId);
    const resolvedTimeLabel =
      activeTab === 'weekly' || existing?.kind === 'weekly'
        ? existing?.timeLabel || 'Haftalık'
        : activeTab === 'daily' || existing?.kind === 'daily'
        ? existing?.timeLabel || 'Günlük'
        : editTimeLabel.trim() || existing?.timeLabel || 'Odak';
    const resolvedDurationMins =
      activeTab === 'weekly'
        ? existing?.durationMins || 30
        : Math.max(5, Number(editDurationMins) || 30);

    onUpdateManualTask(taskId, {
      title: editTitle.trim(),
      timeLabel: resolvedTimeLabel,
      durationMins: resolvedDurationMins,
    });
    setEditingTaskId(null);
  };

  const submitFeedbackToAi = async (textToSend: string) => {
    const cleanText = textToSend.trim();
    if (!cleanText || revising) return;

    if (!hasApiKey) {
      await onApplyAiFeedback(cleanText);
      return;
    }

    setIsChatOpen(true);
    setRevising(true);
    setChatBubbles((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: cleanText },
    ]);

    try {
      const res = await onApplyAiFeedback(cleanText);
      if (res) {
        setDismissedFeedbackBannerId(null);
        setChatBubbles((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'ai',
            text: res.reply,
            meta: res.usedLocalFallback
              ? 'Koçluk modu · Programda işaretlendi'
              : `${res.durationMs} ms · Programda işaretlendi`,
          },
        ]);
      } else {
        setChatBubbles((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'ai',
            text: 'Devam etmek için geçerli bir Gemini API anahtarı girmeniz gerekiyor.',
          },
        ]);
      }
    } finally {
      setRevising(false);
    }
  };

  const handleFeedbackFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = feedbackInput.trim();
    if (!text) return;
    if (!hasApiKey) {
      await onApplyAiFeedback(text);
      return;
    }
    setFeedbackInput('');
    await submitFeedbackToAi(text);
  };

  return (
    <div className="lg:col-span-9 xl:col-span-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* ORTA ÇALIŞMA ALANI */}
      <main className="lg:col-span-7 xl:col-span-8 flex flex-col gap-5">
        {/* Üst Karşılama Satırı */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-lagoon tracking-tight">
              Merhaba, {firstName}
            </h1>
            <p className="text-xs sm:text-sm text-lagoon/70 mt-0.5">
              Hedef: <strong className="text-lagoon">{config.goal}</strong>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>Seçenek {config.activeScenarioKey}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenBuilder}
              className="px-3.5 py-2 rounded-2xl bg-blush/75 hover:bg-blush text-lagoon font-display font-bold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5 text-rosewood" />
              <span>Yeni Yol Haritası</span>
            </button>
          </div>
        </div>

        {/* PROGRAMDA GÖRÜNÜR AI GERİ BİLDİRİM & REVİZYON BANDI */}
        {showFeedbackBanner && latestFeedback && (
          <section className="bg-cardwhite rounded-[22px] p-4 sm:p-5 border border-rosewood/35 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blush/65 text-lagoon flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4 text-rosewood" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-display font-bold text-lagoon">
                      AI Geri Bildirimi Programa Uygulandı
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[11px] text-lagoon/65">
                      {latestFeedback.durationMs} ms · {latestFeedback.affectedCount} öğe güncellendi
                    </span>
                  </div>
                  <p className="text-xs text-lagoon/80 mt-1">
                    <strong>Geri Bildiriminiz:</strong> “{latestFeedback.userPrompt}”
                  </p>
                  <p className="text-xs text-lagoon/75 mt-0.5">
                    <strong>Yapılan Değişiklik:</strong> {latestFeedback.feedbackSummary}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {feedbackHistory.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFeedbackLog((v) => !v)}
                    className="px-2.5 py-1.5 rounded-xl bg-vanilla hover:bg-blush/40 text-[11px] font-display font-bold text-lagoon flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <History className="w-3.5 h-3.5 text-rosewood" />
                    <span>Geçmiş ({feedbackHistory.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDismissedFeedbackBannerId(latestFeedback.id)}
                  className="p-1.5 rounded-xl hover:bg-vanilla text-lagoon/55 cursor-pointer"
                  aria-label="Bildirim bandını gizle"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {showAllFeedbackLog && feedbackHistory.length > 1 && (
              <div className="pt-2.5 border-t border-lagoon/10 space-y-1.5 max-h-36 overflow-y-auto">
                {feedbackHistory.slice(1).map((entry) => (
                  <div
                    key={entry.id}
                    className="text-[11px] text-lagoon/75 flex flex-wrap items-center justify-between gap-2 py-1"
                  >
                    <span>
                      <strong>“{entry.userPrompt}”</strong> — {entry.feedbackSummary}
                    </span>
                    <span className="font-mono tabular-nums text-lagoon/55">
                      {entry.dateKey} · {entry.durationMs} ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* GÖREVLER & KAYNAK AKIŞI KARTI (MANUEL EKLEME + DÜZENLEME + AI GERİ BİLDİRİM İŞARETLERİ) */}
        <section className="bg-cardwhite rounded-[22px] p-5 sm:p-6 border border-lagoon/10 flex-1 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-lagoon/10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-blush/60 text-lagoon flex items-center justify-center">
                <CheckSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg text-lagoon">
                  Görevler ve Kaynak Akışı
                </h2>
                <p className="text-xs text-lagoon/60 tabular-nums">
                  {completedInTab} / {visibleItems.length} tamamlandı · Tarih: {selectedDateKey}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'daily' && onGenerateDailyTasks && (
                <button
                  type="button"
                  disabled={generatingDailyTasks}
                  onClick={onGenerateDailyTasks}
                  className="px-3 py-2 rounded-xl bg-blush/70 hover:bg-blush text-lagoon text-xs font-display font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {generatingDailyTasks ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rosewood" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-rosewood" />
                  )}
                  <span>{generatingDailyTasks ? 'Üretiliyor...' : 'AI Görev Üret'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddTaskForm((v) => !v)}
                className="px-3 py-2 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-blush" />
                <span>Manuel Ekle</span>
              </button>
              <button
                type="button"
                onClick={onCopyAgenda}
                className="px-3 py-2 rounded-xl bg-vanilla hover:bg-blush/40 text-lagoon border border-lagoon/15 text-xs font-display font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <ClipboardCopy className="w-3.5 h-3.5 text-rosewood" />
                <span>Ajanda Kopyala</span>
              </button>
            </div>
          </div>

          {/* 3 Sekme */}
          <div className="flex flex-wrap items-center gap-2 my-4">
            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'daily'
                  ? 'bg-lagoon text-vanilla'
                  : 'bg-vanilla text-lagoon/75 hover:bg-blush/35'
              }`}
            >
              Günlük
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('weekly')}
              className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'weekly'
                  ? 'bg-lagoon text-vanilla'
                  : 'bg-vanilla text-lagoon/75 hover:bg-sage/30'
              }`}
            >
              Haftalık Plan ({weeklyTabTasks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('resources')}
              className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                activeTab === 'resources'
                  ? 'bg-lagoon text-vanilla'
                  : 'bg-vanilla text-lagoon/75 hover:bg-misty/35'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5 text-rosewood" />
              <span>Okunacak / İzlenecekler ({resourceTasks.length})</span>
            </button>
          </div>

          {/* Manuel Görev / Haftalık Hedef / Kaynak Ekleme Formu */}
          {showAddTaskForm && (
            <form
              onSubmit={handleManualTaskSubmit}
              className="mb-4 p-4 rounded-2xl bg-vanilla/85 border border-lagoon/15 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-display font-bold text-lagoon">
                  {activeTab === 'daily'
                    ? `${selectedDateKey} için Yeni Manuel Görev`
                    : activeTab === 'weekly'
                    ? '7 Günlük Haftalık Plana Görev Ekle'
                    : 'Yeni Manuel Kaynak Ekle'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddTaskForm(false)}
                  className="text-xs text-lagoon/60 hover:text-lagoon cursor-pointer"
                >
                  İptal
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={
                    activeTab === 'resources'
                      ? 'Kaynak adı (örn: Pointer Notları PDF)'
                      : 'Görev başlığı...'
                  }
                  className={`${
                    activeTab === 'weekly'
                      ? 'sm:col-span-12'
                      : activeTab === 'daily'
                      ? 'sm:col-span-9'
                      : 'sm:col-span-6'
                  } px-3.5 py-2 rounded-xl bg-cardwhite border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood`}
                />
                {activeTab === 'resources' && (
                  <select
                    value={newResourceType}
                    onChange={(e) => setNewResourceType(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 rounded-xl bg-cardwhite border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood"
                  >
                    <option value="Doküman">Doküman</option>
                    <option value="Video">Video</option>
                    <option value="Uygulama">Uygulama</option>
                  </select>
                )}
                {activeTab !== 'weekly' && (
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={480}
                      value={newDurationMins}
                      onChange={(e) => setNewDurationMins(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl bg-cardwhite border border-lagoon/15 text-xs font-mono tabular-nums text-lagoon focus:outline-none focus:border-rosewood"
                    />
                    <span className="text-xs text-lagoon/65 shrink-0">dk</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-lagoon text-vanilla text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-blush" />
                  <span>Programa Ekle</span>
                </button>
              </div>
            </form>
          )}

          {/* Görev Listesi */}
          <div className="space-y-2.5 flex-1 overflow-y-auto max-h-[340px] pr-1">
            {visibleItems.length === 0 ? (
              activeTab === 'daily' && generatingDailyTasks ? (
                <div className="p-6 rounded-2xl bg-vanilla/60 border border-dashed border-rosewood/30 text-center flex items-center justify-center gap-2.5 text-xs text-lagoon/80">
                  <Loader2 className="w-4 h-4 animate-spin text-rosewood" />
                  <span>Yapay zeka bu gün için otomatik görevler hazırlıyor...</span>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-vanilla/60 border border-dashed border-lagoon/20 text-center space-y-2.5">
                  <p className="text-xs text-lagoon/70">
                    Bu sekme için henüz görev eklenmedi.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {activeTab === 'daily' && onGenerateDailyTasks && (
                      <button
                        type="button"
                        onClick={onGenerateDailyTasks}
                        className="px-3.5 py-2 rounded-xl bg-blush/75 hover:bg-blush text-lagoon text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-rosewood" />
                        <span>AI ile Görev Üret</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAddTaskForm(true)}
                      className="px-3.5 py-2 rounded-xl bg-lagoon text-vanilla text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-blush" />
                      <span>İlk Öğeyi Manuel Ekle</span>
                    </button>
                  </div>
                </div>
              )
            ) : (
              visibleItems.map((item) => {
                const isEditing = editingTaskId === item.id;
                const isAiFeedback = item.source === 'ai-feedback';
                const isEmailScan = item.source === 'email-scan';

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      item.done
                        ? 'bg-vanilla/60 border-lagoon/10 opacity-75'
                        : isAiFeedback
                        ? 'bg-blush/20 border-rosewood/35'
                        : 'bg-cardwhite hover:bg-vanilla/70 border-lagoon/10'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className={`${
                              activeTab === 'weekly'
                                ? 'sm:col-span-12'
                                : activeTab === 'daily'
                                ? 'sm:col-span-9'
                                : 'sm:col-span-6'
                            } px-3 py-1.5 rounded-lg bg-vanilla border border-lagoon/20 text-xs text-lagoon`}
                          />
                          {activeTab === 'resources' && (
                            <input
                              type="text"
                              value={editTimeLabel}
                              onChange={(e) => setEditTimeLabel(e.target.value)}
                              className="sm:col-span-3 px-3 py-1.5 rounded-lg bg-vanilla border border-lagoon/20 text-xs text-lagoon"
                            />
                          )}
                          {activeTab !== 'weekly' && (
                            <input
                              type="number"
                              min={5}
                              max={480}
                              value={editDurationMins}
                              onChange={(e) => setEditDurationMins(Number(e.target.value))}
                              className="sm:col-span-3 px-3 py-1.5 rounded-lg bg-vanilla border border-lagoon/20 text-xs font-mono tabular-nums text-lagoon"
                            />
                          )}
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-lagoon/65 hover:text-lagoon cursor-pointer"
                          >
                            İptal
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditTask(item.id)}
                            className="px-3 py-1 rounded-lg bg-lagoon text-vanilla text-xs font-bold cursor-pointer"
                          >
                            Kaydet
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onToggleTask(item.id)}
                          className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div
                            className={`w-5 h-5 mt-0.5 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                              item.done
                                ? 'bg-sage border-sage text-lagoon'
                                : 'border-lagoon/30 hover:border-rosewood'
                            }`}
                          >
                            {item.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs sm:text-sm font-medium text-lagoon ${
                                item.done ? 'line-through text-lagoon/55' : ''
                              }`}
                            >
                              {item.title}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-lagoon/65">
                              {activeTab === 'resources' && (
                                <>
                                  <span className="font-mono tabular-nums font-semibold text-lagoon/80">
                                    {item.timeLabel}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              {activeTab !== 'weekly' && (
                                <>
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="w-3 h-3" />
                                    {item.duration}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span
                                className={
                                  isAiFeedback
                                    ? 'font-bold text-rosewood'
                                    : isEmailScan
                                    ? 'font-semibold text-lagoon'
                                    : 'text-lagoon/60'
                                }
                              >
                                {activeTab === 'weekly' && item.kind === 'daily'
                                  ? `Tamamlanmayan (${item.dateKey})`
                                  : isAiFeedback
                                  ? 'AI Revize'
                                  : isEmailScan
                                  ? 'E-posta'
                                  : item.source === 'manual'
                                  ? 'Manuel'
                                  : 'AI Plan'}
                              </span>
                              {item.feedbackNote && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-rosewood font-medium truncate max-w-xs">
                                    {item.feedbackNote}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditTask(item)}
                            className="p-1.5 rounded-lg hover:bg-vanilla text-lagoon/55 hover:text-lagoon cursor-pointer"
                            aria-label="Görevi düzenle"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTask(item.id)}
                            className="p-1.5 rounded-lg hover:bg-rosewood/15 text-lagoon/45 hover:text-rosewood cursor-pointer"
                            aria-label="Görevi sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ORTALAMA ÇALIŞMA SÜRESİ GRAFİĞİ */}
        <section className="bg-cardwhite rounded-[22px] p-5 sm:p-6 border border-lagoon/10">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display font-bold text-base text-lagoon flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sage" />
                <span>Ortalama Çalışma Süresi Grafiği</span>
              </h3>
              <p className="text-xs text-lagoon/60">
                Görevleri tamamladıkça günlük odaklanma süren canlı güncellenir
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenSera}
                className="px-3 py-1.5 rounded-xl bg-sage/30 hover:bg-sage/45 text-lagoon text-xs font-display font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap tabular-nums"
              >
                <Sprout className="w-3.5 h-3.5 text-lagoon" />
                <span>
                  {activePlant.name} · %{config.activePlantGrowth}
                </span>
              </button>
              <div className="flex items-center gap-2 bg-vanilla px-3.5 py-1.5 rounded-xl border border-lagoon/10 text-xs">
                <span className="text-lagoon/60">Haftalık Ort:</span>
                <strong className="font-display font-extrabold text-lagoon tabular-nums">
                  {avgMins} dk
                </strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2.5 sm:gap-4 items-end h-32 pt-4 px-2 bg-vanilla/50 rounded-2xl border border-lagoon/5">
            {config.weeklyChartMinutes.map((d) => {
              const heightPct = Math.max(18, Math.round((d.mins / maxMins) * 100));
              return (
                <div
                  key={d.day}
                  className="flex flex-col items-center justify-end h-full gap-1.5"
                >
                  <span className="text-[11px] font-mono tabular-nums text-lagoon/70">
                    {d.mins}d
                  </span>
                  <div className="w-full max-w-[34px] h-20 flex items-end justify-center">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-xl transition-all duration-300 ${
                        d.active
                          ? 'bg-gradient-to-t from-rosewood to-blush'
                          : 'bg-lagoon/20 hover:bg-sage/70'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-display font-bold ${
                      d.active ? 'text-rosewood' : 'text-lagoon/65'
                    }`}
                  >
                    {d.day}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* SAĞ SÜTUN: MİNİ TAKVİM + ZAMAN AKIŞI + AÇILIR AI GERİ BİLDİRİM ASİSTANI */}
      <aside className="lg:col-span-5 xl:col-span-4 flex flex-col gap-5 relative">
        {/* Mini Takvim */}
        <section className="bg-cardwhite rounded-[22px] p-5 border border-lagoon/10">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              className="p-1.5 rounded-xl hover:bg-vanilla text-lagoon/70 cursor-pointer"
              aria-label="Önceki ay"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-xs text-lagoon">
                {MONTH_NAMES_TR[calMonth]} {calYear}
              </span>
              {selectedDateKey !== effectiveTodayDateKey && (
                <button
                  type="button"
                  onClick={() => {
                    const todayParts = parseDateKey(effectiveTodayDateKey);
                    setCalYear(todayParts.year);
                    setCalMonth(todayParts.month);
                    onSelectDateKey(effectiveTodayDateKey);
                  }}
                  className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-sage/35 text-lagoon hover:bg-sage/50 transition cursor-pointer"
                >
                  Bugün
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => changeMonth(1)}
              className="p-1.5 rounded-xl hover:bg-vanilla text-lagoon/70 cursor-pointer"
              aria-label="Sonraki ay"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[10px] font-bold text-lagoon/50 mb-1.5">
            <span>Pzt</span>
            <span>Sal</span>
            <span>Çar</span>
            <span>Per</span>
            <span>Cum</span>
            <span>Cmt</span>
            <span>Paz</span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
            {Array.from({ length: startOffset }).map((_, i) => (
              <span key={`prev-${i}`} className="py-1.5 text-lagoon/25">
                {prevMonthDays - startOffset + i + 1}
              </span>
            ))}

            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const d = idx + 1;
              const dk = toDateKey(calYear, calMonth, d);
              const isSelected = dk === selectedDateKey;
              const hasPlan = daysWithTasks.has(dk);

              return (
                <button
                  key={dk}
                  type="button"
                  onClick={() => onSelectDateKey(dk)}
                  className={`py-1.5 rounded-full font-display font-bold transition cursor-pointer ${
                    isSelected
                      ? 'bg-blush text-lagoon ring-2 ring-rosewood/45'
                      : hasPlan
                      ? 'bg-sage/25 text-lagoon hover:bg-sage/40'
                      : 'hover:bg-vanilla text-lagoon/80'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </section>

        {/* Zaman Akışı (Timeline) + Manuel Blok Ekleme */}
        <section className="bg-cardwhite rounded-[22px] p-5 border border-lagoon/10 flex-1 flex flex-col min-h-[260px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-lagoon/10">
            <div>
              <h3 className="font-display font-bold text-base text-lagoon">
                Zaman Akışı ({selectedParts.day} {MONTH_NAMES_TR[selectedParts.month]})
              </h3>
              <p className="text-xs text-lagoon/60">
                Günlük bloklar ve AI geri bildirim güncellemeleri
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddTimelineForm((v) => !v)}
              className="px-2.5 py-1.5 rounded-xl bg-vanilla hover:bg-blush/40 text-lagoon border border-lagoon/15 text-xs font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-rosewood" />
              <span>Blok Ekle</span>
            </button>
          </div>

          {showAddTimelineForm && (
            <form
              onSubmit={handleManualTimelineSubmit}
              className="mt-3 p-3 rounded-2xl bg-vanilla/85 border border-lagoon/15 space-y-2"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={tlTime}
                  onChange={(e) => setTlTime(e.target.value)}
                  placeholder="Saat"
                  className="px-2.5 py-1.5 rounded-xl bg-cardwhite border border-lagoon/15 text-xs font-mono text-lagoon"
                />
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={tlDurationMins}
                  onChange={(e) => setTlDurationMins(Number(e.target.value))}
                  placeholder="dk"
                  className="px-2.5 py-1.5 rounded-xl bg-cardwhite border border-lagoon/15 text-xs font-mono tabular-nums text-lagoon"
                />
                <input
                  type="text"
                  value={tlTag}
                  onChange={(e) => setTlTag(e.target.value)}
                  placeholder="Tür"
                  className="px-2.5 py-1.5 rounded-xl bg-cardwhite border border-lagoon/15 text-xs text-lagoon"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={tlTitle}
                  onChange={(e) => setTlTitle(e.target.value)}
                  placeholder="Zaman bloğu başlığı..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-cardwhite border border-lagoon/15 text-xs text-lagoon"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-lagoon text-vanilla text-xs font-bold cursor-pointer"
                >
                  Ekle
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3 mt-3.5 overflow-y-auto max-h-[250px] pr-1">
            {timelineBlocks.length === 0 ? (
              <p className="text-xs text-lagoon/60 py-4 text-center">
                Bu gün için zaman bloğu yok. Manuel blok ekleyebilir veya AI asistanından
                planlamasını isteyebilirsin.
              </p>
            ) : (
              timelineBlocks.map((ev) => {
                const isAiRev = ev.source === 'ai-feedback';
                return (
                  <div key={ev.id} className="flex items-start gap-2.5">
                    <span className="text-xs font-mono tabular-nums font-semibold text-lagoon/60 w-12 pt-2.5 shrink-0">
                      {ev.timeLabel}
                    </span>
                    <div
                      className={`flex-1 p-3 rounded-2xl border ${
                        isAiRev
                          ? 'bg-blush/35 border-rosewood/35'
                          : ev.source === 'manual'
                          ? 'bg-sage/25 border-sage/50'
                          : 'bg-vanilla/85 border-lagoon/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-lagoon/70">
                        <span>
                          {ev.tag} ·{' '}
                          <strong className={isAiRev ? 'text-rosewood' : 'text-lagoon/80'}>
                            {isAiRev
                              ? 'AI Revize'
                              : ev.source === 'manual'
                              ? 'Manuel'
                              : 'Plan'}
                          </strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums">{ev.duration}</span>
                          <button
                            type="button"
                            onClick={() => onDeleteTask(ev.id)}
                            className="p-0.5 text-lagoon/40 hover:text-rosewood cursor-pointer"
                            aria-label="Bloğu sil"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs font-display font-bold text-lagoon mt-0.5">
                        {ev.title}
                      </p>
                      {ev.feedbackNote && (
                        <p className="text-[11px] text-rosewood mt-0.5">
                          {ev.feedbackNote}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* SAĞ ALTTA AÇILIR AI GERİ BİLDİRİM & REVİZYON ASİSTANI */}
        <div className="sticky bottom-4 z-30 mt-auto">
          {isChatOpen && (
            <div className="mb-2.5 bg-cardwhite rounded-[22px] border-2 border-lagoon/15 shadow-2xl overflow-hidden flex flex-col">
              <div className="bg-lagoon text-vanilla px-4 py-3 flex items-center justify-between">
                <div>
                  <span className="font-display font-bold text-xs block">
                    AI Geri Bildirim & Canlı Revizyon
                  </span>
                  <span className="text-[10px] text-misty">
                    Düşük düşünme süresi · Değişiklikler programda görünür
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {onOpenApiKeyModal && (
                    <button
                      type="button"
                      onClick={onOpenApiKeyModal}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-display font-bold text-blush flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{hasApiKey ? 'Anahtar' : 'Anahtar Gir'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsChatOpen(false)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-vanilla/80 cursor-pointer"
                    aria-label="Sohbeti kapat"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-3.5 space-y-2.5 max-h-60 overflow-y-auto bg-vanilla/60 text-xs">
                {chatBubbles.map((b) => (
                  <div
                    key={b.id}
                    className={
                      b.role === 'user'
                        ? 'ml-6 bg-lagoon text-vanilla rounded-2xl rounded-tr-sm p-2.5 leading-relaxed'
                        : 'mr-4 bg-cardwhite border border-lagoon/10 text-lagoon rounded-2xl rounded-tl-sm p-2.5 leading-relaxed'
                    }
                  >
                    <p>{b.text}</p>
                    {b.meta && (
                      <p className="text-[10px] font-mono tabular-nums text-rosewood mt-1">
                        {b.meta}
                      </p>
                    )}
                  </div>
                ))}
                {revising && (
                  <div className="mr-4 bg-cardwhite border border-lagoon/10 text-lagoon/70 rounded-2xl p-2.5 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rosewood" />
                    <span>Geri bildiriminiz programa işleniyor...</span>
                  </div>
                )}
              </div>

              <div className="px-3 py-2 bg-cardwhite border-t border-lagoon/10 flex gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  disabled={revising}
                  onClick={() =>
                    submitFeedbackToAi('Bu hafta 2 gün aksadı, bugünkü planı sıkıştırarak kurtar')
                  }
                  className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-blush/50 hover:bg-blush text-lagoon transition cursor-pointer whitespace-nowrap"
                >
                  2 gün aksadı, kurtar
                </button>
                <button
                  type="button"
                  disabled={revising}
                  onClick={() =>
                    submitFeedbackToAi('Sınav haftam yaklaşıyor, bugünkü görevleri hafiflet')
                  }
                  className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-sage/35 hover:bg-sage/60 text-lagoon transition cursor-pointer whitespace-nowrap"
                >
                  Sınav haftası hafiflet
                </button>
              </div>

              <form
                onSubmit={handleFeedbackFormSubmit}
                className="p-2.5 bg-cardwhite border-t border-lagoon/10 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={feedbackInput}
                  onChange={(e) => setFeedbackInput(e.target.value)}
                  placeholder="AI asistanına geri bildirim yaz..."
                  className="flex-1 px-3 py-2 rounded-xl bg-vanilla border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood"
                />
                <button
                  type="submit"
                  disabled={revising}
                  className="p-2.5 rounded-xl bg-lagoon text-vanilla hover:bg-lagoon/90 transition cursor-pointer shrink-0 disabled:opacity-60"
                  aria-label="Gönder"
                >
                  <Send className="w-3.5 h-3.5 text-blush" />
                </button>
              </form>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsChatOpen((v) => !v)}
            className="w-full bg-lagoon hover:bg-lagoon/95 text-vanilla px-4 py-3.5 rounded-[22px] shadow-md flex items-center justify-between border border-white/10 transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-2xl bg-blush text-lagoon flex items-center justify-center font-display font-extrabold text-xs">
                AI
              </div>
              <div className="text-left">
                <span className="block font-display font-bold text-xs text-vanilla">
                  AI Asistan · Geri Bildirim Ver
                </span>
                <span className="block text-[11px] text-misty">
                  {latestFeedback
                    ? `Son revizyon: ${latestFeedback.durationMs} ms`
                    : 'Hızlı revizyon ve program güncelleme'}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-white/10 text-xs font-semibold text-blush flex items-center gap-1 whitespace-nowrap">
              <span>Sohbet</span>
              <MessageCircle className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
};
