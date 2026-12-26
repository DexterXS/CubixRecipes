import { type DragEvent, type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Panel } from '../../components/Panel';
import { IconSurfaceSettingsHost } from '../icon-settings/IconSurfaceSettingsHost';
import { createRecipeTask, deleteRecipeTask, listRecipeTasks, listTaskAssignees, reorderRecipeTasks, updateRecipeTask, updateRecipeTaskBoardMode } from '../../services/api';
import { AuthUser, RecipeTask, RecipeTaskBoardMode, RecipeTaskPriority, RecipeTaskStatus, RecipeTaskChecklistGroup } from '../../types';
import { applyTaskTextTemplate, defaultTaskTemplate, loadTaskDefaultTemplate, RecipeTaskDefaultTemplate, saveTaskDefaultTemplate, taskTemplateDateInputValue, taskTemplateEmails } from './taskDefaults';
import './RecipeTasksBoard.css';
import { TaskChecklistEditor, TaskEmojiPicker } from './TaskChecklistEditor';

const statuses: Array<{ id: RecipeTaskStatus; label: string }> = [
  { id: 'planned', label: 'Запланировано' },
  { id: 'in_progress', label: 'В процессе' },
  { id: 'review', label: 'На проверку' },
  { id: 'done', label: 'Готово' }
];

const priorityLabels: Record<RecipeTaskPriority, string> = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
  urgent: 'Срочный'
};

const priorityRank: Record<RecipeTaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3
};

const DEFAULT_TASK_TITLE = 'Новая задача';
const DAY_MS = 24 * 60 * 60 * 1000;
export interface RecipeTaskItemOption {
  raw: string;
  title: string;
  searchText: string;
}

export interface RecipeTaskPrefillItem {
  raw: string;
  title: string;
  nonce: number;
}

interface TaskFormState {
  itemRaw: string;
  itemTitle: string;
  itemSearchText: string;
  title: string;
  description: string;
  status: RecipeTaskStatus;
  priority: RecipeTaskPriority;
  estimatedDays: number;
  deadlineDate: string;
  assigneeEmail: string;
  helperEmailsText: string;
  emoji: string;
  parentId: string;
  checklistGroups: RecipeTaskChecklistGroup[];
}

interface TaskUserOption {
  email: string;
  label: string;
  searchText: string;
}

interface RecipeTasksBoardProps {
  authUser: AuthUser;
  itemOptions: RecipeTaskItemOption[];
  prefillItem?: RecipeTaskPrefillItem | null;
  onOpenRecipe?: (raw: string) => void;
  renderItemIcon: (raw: string) => ReactNode;
  renderItemTooltip?: (raw: string) => ReactNode;
  resolveItemTitle: (raw: string) => string;
}

function todayDateInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function daysUntilDeadline(deadlineDate: string, now = new Date()): number {
  if (!deadlineDate) return 0;
  const today = new Date(`${todayDateInputValue(now)}T00:00:00`);
  const deadline = new Date(`${deadlineDate}T00:00:00`);
  if (!Number.isFinite(today.getTime()) || !Number.isFinite(deadline.getTime())) return 0;
  return Math.max(0, Math.ceil((deadline.getTime() - today.getTime()) / DAY_MS));
}

function estimatedDaysForPayload(deadlineDate: string): number {
  return Math.max(1, Math.min(365, daysUntilDeadline(deadlineDate) || 1));
}

function emptyForm(currentItemRaw = '', currentItemTitle = '', authEmail = ''): TaskFormState {
  const itemTitle = currentItemTitle || currentItemRaw;
  return {
    itemRaw: currentItemRaw,
    itemTitle,
    itemSearchText: itemTitle || currentItemRaw,
    title: itemTitle || currentItemRaw || '',
    description: '',
    status: 'planned',
    priority: 'normal',
    estimatedDays: 1,
    deadlineDate: todayDateInputValue(),
    assigneeEmail: authEmail,
    helperEmailsText: '',
    emoji: '',
    parentId: '',
    checklistGroups: []
  };
}

function formWithTaskDefaults(template: RecipeTaskDefaultTemplate, currentItemRaw = '', currentItemTitle = '', authEmail = ''): TaskFormState {
  const base = emptyForm(currentItemRaw, currentItemTitle, authEmail);
  if (!template.enabled) return base;
  const itemTitle = currentItemTitle || currentItemRaw;
  return {
    ...base,
    title: applyTaskTextTemplate(template.titleTemplate, itemTitle, currentItemRaw) || base.title,
    description: applyTaskTextTemplate(template.descriptionTemplate, itemTitle, currentItemRaw),
    status: template.status,
    priority: template.priority,
    deadlineDate: taskTemplateDateInputValue(template.deadlineDays),
    assigneeEmail: template.assigneeEmail || authEmail,
    helperEmailsText: taskTemplateEmails(template.helperEmailsText).join(', ')
  };
}

function formFromTask(task: RecipeTask): TaskFormState {
  return {
    itemRaw: task.itemRaw,
    itemTitle: task.itemTitle,
    itemSearchText: task.itemTitle || task.itemRaw,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    estimatedDays: task.estimatedDays,
    deadlineDate: task.deadlineDate,
    assigneeEmail: task.assigneeEmail,
    helperEmailsText: task.helperEmails.join(', '),
    emoji: task.emoji ?? '',
    parentId: task.parentId ?? '',
    checklistGroups: task.checklistGroups ?? []
  };
}

function helperEmailsFromText(value: string): string[] {
  const seen = new Set<string>();
  return value
    .replace(/,/g, '\n')
    .split('\n')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => {
      if (!item || seen.has(item)) return false;
      seen.add(item);
      return true;
    });
}

function payloadFromForm(form: TaskFormState) {
  const itemRaw = form.itemRaw.trim();
  const itemTitle = form.itemTitle.trim() || itemRaw;
  return {
    itemRaw,
    itemTitle,
    title: form.title.trim() || itemTitle || itemRaw || 'Задача',
    description: form.description.trim(),
    status: form.status,
    priority: form.priority,
    estimatedDays: estimatedDaysForPayload(form.deadlineDate),
    deadlineDate: form.deadlineDate,
    assigneeEmail: form.assigneeEmail.trim().toLowerCase(),
    helperEmails: helperEmailsFromText(form.helperEmailsText),
    emoji: form.emoji.trim(),
    parentId: form.parentId.trim(),
    checklistGroups: form.checklistGroups
  };
}

function formatDateTime(value: number): string {
  return value ? new Date(value).toLocaleString() : '-';
}

function isOverdue(task: RecipeTask): boolean {
  if (!task.deadlineDate || task.status === 'done') return false;
  const deadline = new Date(`${task.deadlineDate}T23:59:59`);
  return Number.isFinite(deadline.getTime()) && deadline.getTime() < Date.now();
}

function looksLikeRawItem(value: string): boolean {
  return /^<[^>]+>(?:\.withTag\([\s\S]*\))?$/.test(value.trim());
}

function shouldAutoReplaceTitle(form: TaskFormState): boolean {
  const title = form.title.trim();
  return !title || title === DEFAULT_TASK_TITLE || title === form.itemRaw || title === form.itemTitle;
}

export function RecipeTasksBoard({ authUser, itemOptions, prefillItem, onOpenRecipe, renderItemIcon, renderItemTooltip, resolveItemTitle }: RecipeTasksBoardProps) {
  const [tasks, setTasks] = useState<RecipeTask[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [boardMode, setBoardMode] = useState<RecipeTaskBoardMode>('free');
  const [statusText, setStatusText] = useState('Загрузка...');
  const [isCreating, setIsCreating] = useState(false);
  const [createForm, setCreateForm] = useState<TaskFormState>(() => emptyForm('', '', authUser.email));
  const [isTaskDefaultsOpen, setIsTaskDefaultsOpen] = useState(false);
  const [taskDefaultTemplate, setTaskDefaultTemplate] = useState<RecipeTaskDefaultTemplate>(() => loadTaskDefaultTemplate());
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<TaskFormState | null>(null);
  const [editBaseUpdatedAt, setEditBaseUpdatedAt] = useState<number | null>(null);
  const [isSavingTask, setIsSavingTask] = useState(false);
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [activeItemPickerKey, setActiveItemPickerKey] = useState<string | null>(null);
  const [activeUserPickerKey, setActiveUserPickerKey] = useState<string | null>(null);
  const [taskSearch, setTaskSearch] = useState('');
  const [myTasksOnly, setMyTasksOnly] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<'all' | RecipeTaskPriority>('all');
  const [activeParentId, setActiveParentId] = useState('');
  const [taskStatusTab, setTaskStatusTab] = useState<RecipeTaskStatus | 'all'>('all');

  const taskChildren = useMemo(() => {
    const map = new Map<string, RecipeTask[]>();
    tasks.forEach((task) => {
      const parent = task.parentId ?? '';
      map.set(parent, [...(map.get(parent) ?? []), task]);
    });
    return map;
  }, [tasks]);

  function taskDepth(taskId: string): number {
    let depth = 0;
    let current = tasks.find((task) => task.id === taskId);
    const seen = new Set<string>();
    while (current?.parentId && !seen.has(current.id)) {
      seen.add(current.id);
      depth += 1;
      current = tasks.find((task) => task.id === current?.parentId);
    }
    return depth;
  }

  function isTaskDescendant(candidateId: string, ancestorId: string): boolean {
    let current = tasks.find((task) => task.id === candidateId);
    const seen = new Set<string>();
    while (current?.parentId && !seen.has(current.id)) {
      if (current.parentId === ancestorId) return true;
      seen.add(current.id);
      current = tasks.find((task) => task.id === current?.parentId);
    }
    return false;
  }

  const visibleTasks = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    return tasks.filter((task) => {
      if ((task.parentId ?? '') !== activeParentId) return false;
      if (myTasksOnly && task.assigneeEmail.trim().toLowerCase() !== authUser.email.trim().toLowerCase()) return false;
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (!query) return true;
      return `${task.title} ${task.description} ${task.itemTitle} ${task.itemRaw} ${task.assigneeEmail}`.toLowerCase().includes(query);
    });
  }, [tasks, taskSearch, myTasksOnly, priorityFilter, activeParentId, authUser.email]);

  const activeBreadcrumb = useMemo(() => {
    const result: RecipeTask[] = [];
    let currentId = activeParentId;
    const seen = new Set<string>();
    while (currentId && !seen.has(currentId)) {
      const current = tasks.find((task) => task.id === currentId);
      if (!current) break;
      result.unshift(current);
      seen.add(current.id);
      currentId = current.parentId ?? '';
    }
    return result;
  }, [tasks, activeParentId]);

  const normalizedItemOptions = useMemo(() => {
    const unique = new Map<string, RecipeTaskItemOption>();
    itemOptions.forEach((option) => {
      const raw = option.raw.trim();
      if (!raw || unique.has(raw)) return;
      const title = option.title.trim() || raw;
      unique.set(raw, {
        raw,
        title,
        searchText: `${option.searchText} ${raw} ${title}`.toLowerCase()
      });
    });
    return [...unique.values()];
  }, [itemOptions]);

  const userOptions = useMemo<TaskUserOption[]>(() => {
    const byEmail = new Map<string, TaskUserOption>();
    const pushUser = (user: AuthUser) => {
      const email = user.email.trim().toLowerCase();
      if (!email || byEmail.has(email)) return;
      const label = user.name && user.name !== user.email ? `${user.name} (${email})` : email;
      byEmail.set(email, {
        email,
        label,
        searchText: `${email} ${user.name ?? ''}`.toLowerCase()
      });
    };
    pushUser(authUser);
    users.forEach(pushUser);
    return [...byEmail.values()].sort((left, right) => left.email.localeCompare(right.email));
  }, [authUser, users]);

  useEffect(() => {
    let cancelled = false;
    async function loadBoard() {
      setStatusText('Загрузка...');
      try {
        const [board, userPayload] = await Promise.all([listRecipeTasks(), listTaskAssignees()]);
        if (!cancelled) {
          setTasks(board.tasks);
          setBoardMode(board.boardMode);
          setUsers(userPayload.users);
          setStatusText(`Задач: ${board.tasks.length}`);
        }
      } catch (error) {
        if (!cancelled) {
          setStatusText(error instanceof Error ? error.message : String(error));
        }
      }
    }
    void loadBoard();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setCreateForm((current) => {
      if (current.itemRaw || current.title) return current;
      return formWithTaskDefaults(taskDefaultTemplate, '', '', authUser.email);
    });
  }, [authUser.email, taskDefaultTemplate]);

  useEffect(() => {
    if (!prefillItem?.raw) return;
    setCreateForm(emptyForm(prefillItem.raw, prefillItem.title, authUser.email));
    setActiveItemPickerKey(null);
    setIsCreating(true);
  }, [authUser.email, prefillItem?.nonce, prefillItem?.raw, prefillItem?.title]);

  function sortedTasksForStatus(status: RecipeTaskStatus): RecipeTask[] {
    const statusTasks = visibleTasks.filter((task) => task.status === status);
    if (boardMode === 'priority') {
      return [...statusTasks].sort((left, right) => priorityRank[left.priority] - priorityRank[right.priority] || left.deadlineDate.localeCompare(right.deadlineDate) || left.sortOrder - right.sortOrder);
    }
    if (boardMode === 'deadline') {
      return [...statusTasks].sort((left, right) => (left.deadlineDate || '9999-12-31').localeCompare(right.deadlineDate || '9999-12-31') || priorityRank[left.priority] - priorityRank[right.priority]);
    }
    if (boardMode === 'created') {
      return [...statusTasks].sort((left, right) => left.createdAt - right.createdAt);
    }
    return [...statusTasks].sort((left, right) => left.sortOrder - right.sortOrder || right.updatedAt - left.updatedAt);
  }

  async function refreshBoard() {
    try {
      const board = await listRecipeTasks();
      setTasks(board.tasks);
      setBoardMode(board.boardMode);
      setStatusText(`Задач: ${board.tasks.length}`);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    }
  }

  async function saveBoardMode(nextMode: RecipeTaskBoardMode) {
    setBoardMode(nextMode);
    try {
      const board = await updateRecipeTaskBoardMode(nextMode);
      setTasks(board.tasks);
      setBoardMode(board.boardMode);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    }
  }

  async function submitCreate(event: FormEvent) {
    event.preventDefault();
    if (isSavingTask) return;
    if (!createForm.title.trim() && !createForm.itemRaw.trim()) {
      setStatusText('Добавьте название задачи');
      return;
    }
    setIsSavingTask(true);
    try {
      const payload = await createRecipeTask(payloadFromForm(createForm));
      setTasks((current) => [payload.task, ...current]);
      setCreateForm(emptyForm('', '', authUser.email));
      setIsCreating(false);
      setEditorExpanded(false);
      setStatusText('Задача создана');
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSavingTask(false);
    }
  }

  async function submitEdit(task: RecipeTask, event: FormEvent) {
    event.preventDefault();
    if (isSavingTask) return;
    const form = editForm ?? formFromTask(task);
    if (!form.title.trim() && !form.itemRaw.trim()) {
      setStatusText('Добавьте название задачи');
      return;
    }
    setIsSavingTask(true);
    try {
      const payload = await updateRecipeTask(task.id, { ...payloadFromForm(form), expectedUpdatedAt: editBaseUpdatedAt ?? task.updatedAt });
      setTasks((current) => current.map((item) => item.id === payload.task.id ? payload.task : item));
      setEditingTaskId(null);
      setEditForm(null);
      setEditorExpanded(false);
      setStatusText('Задача обновлена');
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSavingTask(false);
    }
  }

  async function removeTask(task: RecipeTask) {
    const children = taskChildren.get(task.id) ?? [];
    if (children.length) {
      setStatusText('Нельзя удалить задачу с подзадачами. Сначала переместите или удалите их.');
      return;
    }
    if (!window.confirm(`Удалить задачу «${task.title || task.itemTitle || 'Без названия'}»?`)) return;
    try {
      await deleteRecipeTask(task.id);
      setTasks((current) => current.filter((item) => item.id !== task.id));
      if (editingTaskId === task.id) {
          setEditingTaskId(null);
          setEditForm(null);
          setEditorExpanded(false);
      }
      setStatusText('Задача удалена');
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    }
  }

  async function clearDoneTasks(doneTasks: RecipeTask[]) {
    const eligible = doneTasks.filter((task) => !(taskChildren.get(task.id)?.length));
    const skipped = doneTasks.length - eligible.length;
    if (!eligible.length) { setStatusText('Нет готовых задач без подзадач. Сначала разберите подзадачи.'); return; }
    if (!window.confirm(`Удалить ${eligible.length} готовых задач? Задачи с подзадачами останутся.`)) return;
    const results = await Promise.allSettled(eligible.map((task) => deleteRecipeTask(task.id)));
    const deleted = new Set(eligible.filter((_, index) => results[index].status === 'fulfilled').map((task) => task.id));
    setTasks((current) => current.filter((task) => !deleted.has(task.id)));
    setStatusText(`Удалено: ${deleted.size}${skipped ? ` · с подзадачами оставлено: ${skipped}` : ''}${eligible.length !== deleted.size ? ` · не удалось: ${eligible.length - deleted.size}` : ''}`);
  }

  function beginDrag(taskId: string) {
    setDraggedTaskId(taskId);
  }

  function allowDrop(event: DragEvent) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  async function dropTask(targetStatus: RecipeTaskStatus, beforeTaskId?: string) {
    if (!draggedTaskId) return;
    const dragged = tasks.find((task) => task.id === draggedTaskId);
    setDraggedTaskId(null);
    if (!dragged || dragged.id === beforeTaskId || taskSearch.trim() || myTasksOnly || priorityFilter !== 'all') return;
    try {
      if (boardMode !== 'free') {
        if (dragged.status === targetStatus) return;
        const payload = await updateRecipeTask(dragged.id, { status: targetStatus, expectedUpdatedAt: dragged.updatedAt });
        setTasks((current) => current.map((task) => task.id === payload.task.id ? payload.task : task));
        return;
      }
      const targetList = sortedTasksForStatus(targetStatus).filter((task) => task.id !== dragged.id);
      const beforeIndex = beforeTaskId ? targetList.findIndex((task) => task.id === beforeTaskId) : -1;
      targetList.splice(beforeIndex >= 0 ? beforeIndex : targetList.length, 0, { ...dragged, status: targetStatus });
      const updated = targetList.map((task, i) => ({ id: task.id, status: targetStatus, sortOrder: (i + 1) * 1000 }))
        .filter((item) => { const task = tasks.find((t) => t.id === item.id); return task?.status !== item.status || task?.sortOrder !== item.sortOrder; });
      if (updated.length) { const result = await reorderRecipeTasks(updated); setTasks(result.tasks); }
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : String(error));
    }
  }

  function updateCreateForm(patch: Partial<TaskFormState>) {
    setCreateForm((current) => ({ ...current, ...patch }));
  }

  function updateTaskDefaultTemplate(patch: Partial<RecipeTaskDefaultTemplate>) {
    setTaskDefaultTemplate((current) => ({ ...current, ...patch }));
  }

  function persistTaskDefaultTemplate() {
    const normalized = saveTaskDefaultTemplate(taskDefaultTemplate);
    setTaskDefaultTemplate(normalized);
    setStatusText(normalized.enabled ? 'Шаблон задач по умолчанию сохранен' : 'Шаблон задач по умолчанию выключен');
  }

  function updateEditForm(patch: Partial<TaskFormState>) {
    setEditForm((current) => current ? { ...current, ...patch } : current);
  }

  function beginEditTask(task: RecipeTask) {
    setEditForm(formFromTask(task));
    setEditBaseUpdatedAt(task.updatedAt);
    setEditingTaskId(task.id);
    setEditorExpanded(false);
    setActiveItemPickerKey(null);
  }

  function itemPatchFromSelection(form: TaskFormState, raw: string, title: string): Partial<TaskFormState> {
    const itemRaw = raw.trim();
    const itemTitle = (title || resolveItemTitle(itemRaw) || itemRaw).trim();
    return {
      itemRaw,
      itemTitle,
      itemSearchText: itemTitle || itemRaw,
      ...(shouldAutoReplaceTitle(form) ? { title: itemTitle || itemRaw } : {})
    };
  }

  function itemPatchFromSearchInput(form: TaskFormState, value: string): Partial<TaskFormState> {
    const trimmed = value.trim();
    if (!trimmed) {
      return {
        itemRaw: '',
        itemTitle: '',
        itemSearchText: value,
        ...(shouldAutoReplaceTitle(form) ? { title: '' } : {})
      };
    }
    if (looksLikeRawItem(trimmed)) {
      return {
        ...itemPatchFromSelection(form, trimmed, resolveItemTitle(trimmed)),
        itemSearchText: value
      };
    }
    return {
      itemRaw: '',
      itemTitle: '',
      itemSearchText: value,
      ...(shouldAutoReplaceTitle(form) ? { title: '' } : {})
    };
  }

  function getTaskItemSuggestions(form: TaskFormState): RecipeTaskItemOption[] {
    const query = form.itemSearchText.trim().toLowerCase();
    if (!query) return [];
    const result = normalizedItemOptions
      .filter((option) => option.searchText.includes(query))
      .sort((left, right) => {
        const leftExact = left.raw.toLowerCase() === query || left.title.toLowerCase() === query;
        const rightExact = right.raw.toLowerCase() === query || right.title.toLowerCase() === query;
        if (leftExact !== rightExact) return leftExact ? -1 : 1;
        return left.title.localeCompare(right.title);
      });
    return result.slice(0, 16);
  }

  function getUserSuggestions(query: string, excludedEmails: string[] = []): TaskUserOption[] {
    const normalizedQuery = query.trim().toLowerCase();
    const excluded = new Set(excludedEmails.map((email) => email.trim().toLowerCase()).filter(Boolean));
    return userOptions
      .filter((option) => !excluded.has(option.email))
      .filter((option) => !normalizedQuery || option.searchText.includes(normalizedQuery))
      .slice(0, 12);
  }

  function helperSearchTerm(value: string): string {
    const parts = value.replace(/\n/g, ',').split(',');
    return (parts[parts.length - 1] ?? '').trim();
  }

  function helperEmailsWithSelection(value: string, email: string): string {
    const normalizedEmail = email.trim().toLowerCase();
    const parts = value.replace(/\n/g, ',').split(',');
    parts[parts.length - 1] = normalizedEmail;
    const seen = new Set<string>();
    return parts
      .map((part) => part.trim().toLowerCase())
      .filter((part) => {
        if (!part || seen.has(part)) return false;
        seen.add(part);
        return true;
      })
      .join(', ');
  }

  function renderTaskForm(form: TaskFormState, pickerKey: string, onChange: (patch: Partial<TaskFormState>) => void, onSubmit: (event: FormEvent) => void, submitLabel: string, extraActions?: ReactNode) {
    const suggestions = activeItemPickerKey === pickerKey ? getTaskItemSuggestions(form) : [];
    const selectedItemTitle = form.itemTitle || (form.itemRaw ? resolveItemTitle(form.itemRaw) : '');
    const assigneePickerKey = `${pickerKey}-assignee`;
    const helpersPickerKey = `${pickerKey}-helpers`;
    const helperEmails = helperEmailsFromText(form.helperEmailsText);
    const assigneeSuggestions = activeUserPickerKey === assigneePickerKey ? getUserSuggestions(form.assigneeEmail) : [];
    const helperSuggestions = activeUserPickerKey === helpersPickerKey ? getUserSuggestions(helperSearchTerm(form.helperEmailsText), helperEmails) : [];
    const deadlineDays = daysUntilDeadline(form.deadlineDate);
    return (
      <form className="task-form" onSubmit={onSubmit}>
        <div className="task-form-grid">
          <label className="field-block task-item-field">
            <span>Предмет</span>
            <div className={`task-item-picker ${form.itemRaw ? 'has-item' : ''}`.trim()}>
              <span className="task-item-picker-icon" aria-hidden="true">{form.itemRaw ? renderItemIcon(form.itemRaw) : null}</span>
              <input
                aria-label="Предмет"
                value={form.itemSearchText}
                onFocus={() => setActiveItemPickerKey(pickerKey)}
                onChange={(event) => {
                  setActiveItemPickerKey(pickerKey);
                  onChange(itemPatchFromSearchInput(form, event.target.value));
                }}
                placeholder="Название, ID или <mod:item>"
              />
            </div>
            {form.itemRaw ? <code className="task-selected-item-raw">{form.itemRaw}</code> : null}
            {selectedItemTitle && selectedItemTitle !== form.itemSearchText ? <small>{selectedItemTitle}</small> : null}
            {suggestions.length ? (
              <div className="suggestions-list task-item-suggestions" role="listbox" aria-label="task-item-suggestions">
                {suggestions.map((option) => (
                  <button
                    key={option.raw}
                    type="button"
                    className="suggestion-item suggestion-item-with-icon"
                    data-item-raw={option.raw}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      onChange(itemPatchFromSelection(form, option.raw, option.title));
                      setActiveItemPickerKey(null);
                    }}
                  >
                    <span className="suggestion-icon-slot" aria-hidden="true">{renderItemIcon(option.raw)}</span>
                    <div className="suggestion-content">
                      <strong>{option.title}</strong>
                      <span>{option.raw}</span>
                    </div>
                    {renderItemTooltip?.(option.raw)}
                  </button>
                ))}
              </div>
            ) : null}
          </label>
          <label className="field-block"><span>Название</span><input value={form.title} onChange={(event) => onChange({ title: event.target.value })} /></label>
          <label className="field-block"><span>Приоритет</span><select value={form.priority} onChange={(event) => onChange({ priority: event.target.value as RecipeTaskPriority })}>{Object.entries(priorityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label className="field-block"><span>Статус</span><select value={form.status} onChange={(event) => onChange({ status: event.target.value as RecipeTaskStatus })}>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select></label>
          <label className="field-block task-user-field">
            <span>Ответственный</span>
            <input
              aria-label="Ответственный"
              value={form.assigneeEmail}
              onFocus={() => setActiveUserPickerKey(assigneePickerKey)}
              onChange={(event) => {
                setActiveUserPickerKey(assigneePickerKey);
                onChange({ assigneeEmail: event.target.value });
              }}
              placeholder="email или имя"
            />
            {assigneeSuggestions.length ? (
              <div className="suggestions-list task-user-suggestions" role="listbox" aria-label="task-assignee-suggestions">
                {assigneeSuggestions.map((option) => (
                  <button
                    key={option.email}
                    type="button"
                    className="suggestion-item"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      onChange({ assigneeEmail: option.email });
                      setActiveUserPickerKey(null);
                    }}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.email}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </label>
          <label className="field-block task-user-field">
            <span>Помощники</span>
            <input
              aria-label="Помощники"
              value={form.helperEmailsText}
              onFocus={() => setActiveUserPickerKey(helpersPickerKey)}
              onChange={(event) => {
                setActiveUserPickerKey(helpersPickerKey);
                onChange({ helperEmailsText: event.target.value });
              }}
              placeholder="имя или email"
            />
            {helperSuggestions.length ? (
              <div className="suggestions-list task-user-suggestions" role="listbox" aria-label="task-helper-suggestions">
                {helperSuggestions.map((option) => (
                  <button
                    key={option.email}
                    type="button"
                    className="suggestion-item"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      onChange({ helperEmailsText: helperEmailsWithSelection(form.helperEmailsText, option.email) });
                      setActiveUserPickerKey(null);
                    }}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.email}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </label>
          <div className="field-block"><span>Дней</span><output aria-label="Дней" className="task-days-counter">{deadlineDays}</output></div>
          <label className="field-block"><span>Дедлайн</span><input type="date" min={todayDateInputValue()} value={form.deadlineDate} onChange={(event) => onChange({ deadlineDate: event.target.value })} /></label>
        </div>
        <label className="field-block"><span>Описание</span><textarea value={form.description} onChange={(event) => onChange({ description: event.target.value })} /></label>
        <div className="task-editor-extra">
          <div className="field-block task-emoji-field"><span>Эмодзи</span><TaskEmojiPicker label={`${pickerKey}-emoji`} value={form.emoji} onChange={(emoji) => onChange({ emoji })} /></div>
          <label className="field-block"><span>Родительская задача</span><select value={form.parentId} onChange={(event) => onChange({ parentId: event.target.value })}><option value="">Корневая задача</option>{tasks.filter((task) => task.id !== editingTaskId && !isTaskDescendant(task.id, editingTaskId ?? '') && (taskDepth(task.id) < 10 || task.id === form.parentId)).map((task) => <option key={task.id} value={task.id}>{task.emoji ? `${task.emoji} ` : ''}{task.title || task.itemTitle || 'Без названия'}</option>)}</select><small>До 10 уровней вложенности</small></label>
        </div>
        <TaskChecklistEditor groups={form.checklistGroups} onChange={(checklistGroups) => onChange({ checklistGroups })} />
        <div className="inline-actions">
          <button type="submit" disabled={isSavingTask || (!form.title.trim() && !form.itemRaw.trim()) || form.checklistGroups.some((group) => group.items.some((item) => !item.text.trim()))}>{submitLabel}</button>
          {extraActions}
        </div>
      </form>
    );
  }

  function taskProgress(task: RecipeTask): number {
    const groups = task.checklistGroups ?? [];
    const all = groups.flatMap((group) => group.items);
    return all.length ? Math.round((all.filter((item) => item.checked).length / all.length) * 100) : (task.status === 'done' ? 100 : 0);
  }

  function renderTaskCard(task: RecipeTask) {
    const title = task.title || task.itemTitle || (task.itemRaw ? resolveItemTitle(task.itemRaw) : 'Задача');
    const children = taskChildren.get(task.id) ?? [];
    const progress = taskProgress(task);
    const checklistItems = (task.checklistGroups ?? []).flatMap((group) => group.items);
    const checkedItems = checklistItems.filter((item) => item.checked).length;
    const canDrag = !taskSearch.trim() && !myTasksOnly && priorityFilter === 'all';
    return (
      <article key={task.id} aria-label={`task-card-${task.id}`} className={`task-card compact-task-card ${expanded[task.id] ? 'is-expanded' : ''} priority-${task.priority} ${draggedTaskId === task.id ? 'is-dragging' : ''}`.trim()} draggable={canDrag} onClick={(event) => { if ((event.target as HTMLElement).closest('button,select,input')) return; setExpanded((current) => ({ ...current, [task.id]: !current[task.id] })); }} onDragStart={(event) => { if (!canDrag) return; event.dataTransfer.effectAllowed = 'move'; beginDrag(task.id); }} onDragEnd={() => setDraggedTaskId(null)} onDragOver={canDrag ? allowDrop : undefined} onDrop={canDrag ? (event) => { event.preventDefault(); event.stopPropagation(); void dropTask(task.status, task.id); } : undefined}>
        <div className="task-card-summary" data-item-raw={task.itemRaw || undefined}>
          <span className="task-icon-slot">{task.itemRaw ? renderItemIcon(task.itemRaw) : <span className="task-card-emoji">{task.emoji || '📌'}</span>}</span>
          <div className="task-card-main"><strong title={title}>{task.itemRaw && task.emoji ? `${task.emoji} ` : ''}{title}</strong><span>{task.assigneeEmail ? task.assigneeEmail.split('@')[0] : 'Без ответственного'} · {task.deadlineDate || `${task.estimatedDays} дн.`}</span>{task.assigneeEmail ? <span className="task-assignee-full">{task.assigneeEmail}</span> : null}</div>
          <span className={`task-priority priority-${task.priority}`}>{priorityLabels[task.priority]}</span>
          <button type="button" className="task-card-menu-button" aria-label={`Открыть задачу ${task.id}`} onClick={() => beginEditTask(task)}>•••</button>
        </div>
        <div className="task-card-footer"><span className="task-progress"><i style={{ width: `${progress}%` }} /> </span><span>{checklistItems.length ? `${checkedItems}/${checklistItems.length}` : `${progress}%`}</span>{children.length ? <button type="button" className="task-child-link" onClick={() => setActiveParentId(task.id)}>{children.length} подзадач</button> : null}{isOverdue(task) ? <span className="task-overdue">Просрочено</span> : null}</div>
        <div className="task-card-actions">
          <select aria-label="Статус задачи" value={task.status} onChange={(event) => updateRecipeTask(task.id, { status: event.target.value as RecipeTaskStatus, expectedUpdatedAt: task.updatedAt }).then((result) => setTasks((current) => current.map((item) => item.id === result.task.id ? result.task : item))).catch((error) => setStatusText(error instanceof Error ? error.message : String(error)))}>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select>
          <button type="button" disabled={taskDepth(task.id) >= 10} onClick={() => { setCreateForm({ ...emptyForm('', '', authUser.email), parentId: task.id }); setEditorExpanded(false); setIsCreating(true); }}>＋ Подзадача</button>
          {task.itemRaw ? <button type="button" onClick={() => onOpenRecipe?.(task.itemRaw)}>Рецепт</button> : null}
        </div>
        {expanded[task.id] ? <div className="task-card-expanded">
          {task.description ? <p>{task.description}</p> : null}
          <div className="task-expanded-meta"><span>{task.assigneeEmail || 'Без ответственного'}</span>{task.createdByEmail ? <span>Создал: <b>{task.createdByEmail}</b></span> : null}{task.helperEmails.length ? <span>Помощники: {task.helperEmails.join(', ')}</span> : null}</div>
          <div className="task-card-actions"><button type="button" onClick={() => beginEditTask(task)}>Редактировать</button>{task.itemRaw ? <button type="button" onClick={() => onOpenRecipe?.(task.itemRaw)}>Открыть рецепт</button> : null}<button type="button" className="danger-lite-button" onClick={() => void removeTask(task)}>Удалить</button></div>
        </div> : null}
      </article>
    );
  }

  function renderEditModal() {
    if (!editingTaskId || !editForm) return null;
    const task = tasks.find((item) => item.id === editingTaskId);
    if (!task) return null;
    const title = task.title || task.itemTitle || (task.itemRaw ? resolveItemTitle(task.itemRaw) : 'Задача');
    return (
      <div className="modal-backdrop task-editor-backdrop" onMouseDown={(event) => event.stopPropagation()}>
        <div className={`modal task-edit-modal task-editor-drawer ${editorExpanded ? 'is-expanded' : ''}`} role="dialog" aria-modal="true" aria-label="Редактирование задачи" onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <h2>Редактирование задачи</h2>
              <span className="modal-subtitle">{title}</span>
            </div>
            <div className="inline-actions">
              <button type="button" className="ghost-button" onClick={() => setEditorExpanded((value) => !value)}>{editorExpanded ? 'Компактно' : 'Развернуть'}</button>
              <button type="button" className="ghost-button" onClick={() => {
                setEditingTaskId(null);
                setEditForm(null);
                setEditorExpanded(false);
              }}>Закрыть</button>
            </div>
          </div>
          <div className="settings-modal-body">
            <details className="task-audit"><summary>История действий</summary><dl><dt>Создал</dt><dd>{task.createdByEmail || '—'} · {formatDateTime(task.createdAt)}</dd>{task.submittedAt ? <><dt>На проверку</dt><dd>{task.submittedByEmail || '—'} · {formatDateTime(task.submittedAt)}</dd></> : null}{task.approvedAt ? <><dt>Утверждено</dt><dd>{task.reviewedByEmail || '—'} · {formatDateTime(task.approvedAt)}</dd></> : null}</dl></details>
            {renderTaskForm(editForm, `edit-${task.id}`, updateEditForm, (event) => void submitEdit(task, event), 'Сохранить', (
              <>
                <button type="button" className="ghost-button" onClick={() => {
                  setEditingTaskId(null);
                  setEditForm(null);
                }}>Отмена</button>
                <button type="button" className="secondary-button" disabled={!task.itemRaw} onClick={() => {
                  setEditingTaskId(null);
                  setEditForm(null);
                  onOpenRecipe?.(task.itemRaw);
                }}>Открыть рецепт</button>
                <button type="button" className="ghost-button danger-lite-button" onClick={() => void removeTask(task)}>Удалить</button>
              </>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tasks-workspace">
      <Panel title="Задачи" subtitle={statusText} className="tasks-panel">
        <IconSurfaceSettingsHost surfaceId="tasks" title="Настроить иконки задач">
        <div className="tasks-toolbar">
          <div className="inline-actions">
            <button type="button" onClick={() => {
              setCreateForm({ ...formWithTaskDefaults(taskDefaultTemplate, '', '', authUser.email), parentId: activeParentId });
              setActiveItemPickerKey(null);
              setEditorExpanded(false);
              setIsCreating((value) => !value);
            }}>Новая задача</button>
            <button type="button" className="secondary-button" onClick={() => void refreshBoard()}>Обновить</button>
            <button type="button" className="ghost-button" onClick={() => setIsTaskDefaultsOpen((value) => !value)}>Шаблон задач</button>
          </div>
          <label className="field-block task-mode-field">
            <span>Режим</span>
            <select value={boardMode} onChange={(event) => void saveBoardMode(event.target.value as RecipeTaskBoardMode)}>
              <option value="free">Свободный</option>
              <option value="priority">По приоритету</option>
              <option value="deadline">По дедлайну</option>
              <option value="created">По созданию</option>
            </select>
          </label>
        </div>
        <div className="task-board-filters">
          <label className="task-search-field"><span>Поиск</span><input aria-label="Поиск задач" value={taskSearch} onChange={(event) => setTaskSearch(event.target.value)} placeholder="Название, предмет или ответственный" /></label>
          <label className="task-filter-check"><input type="checkbox" checked={myTasksOnly} onChange={(event) => setMyTasksOnly(event.target.checked)} /> Мои задачи</label>
          <label className="task-filter-select"><span>Фильтр</span><select aria-label="Фильтр по приоритету" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as 'all' | RecipeTaskPriority)}><option value="all">Все приоритеты</option>{Object.entries(priorityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          {activeParentId ? <button type="button" className="ghost-button" onClick={() => setActiveParentId('')}>← Все задачи</button> : null}
        </div>
        {activeParentId ? <div className="task-breadcrumb"><button type="button" onClick={() => setActiveParentId('')}>Задачи</button>{activeBreadcrumb.map((task, index) => <span key={task.id} className="task-breadcrumb-part"><span>›</span><button type="button" onClick={() => setActiveParentId(task.id)}>{task.emoji || '•'} {task.title || task.itemTitle || 'Без названия'}</button>{index === activeBreadcrumb.length - 1 ? <strong>·</strong> : null}</span>)}</div> : null}
        {isTaskDefaultsOpen ? (
          <div className="task-defaults-panel">
            <label className="task-default-toggle">
              <input
                type="checkbox"
                checked={taskDefaultTemplate.enabled}
                onChange={(event) => updateTaskDefaultTemplate({ enabled: event.target.checked })}
              />
              <span>Ставить задачи по умолчанию</span>
            </label>
            <div className="task-form-grid">
              <label className="field-block">
                <span>Шаблон названия</span>
                <input value={taskDefaultTemplate.titleTemplate} onChange={(event) => updateTaskDefaultTemplate({ titleTemplate: event.target.value })} placeholder="{item}" />
              </label>
              <label className="field-block">
                <span>Приоритет</span>
                <select value={taskDefaultTemplate.priority} onChange={(event) => updateTaskDefaultTemplate({ priority: event.target.value as RecipeTaskPriority })}>
                  {Object.entries(priorityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <label className="field-block">
                <span>Статус</span>
                <select value={taskDefaultTemplate.status} onChange={(event) => updateTaskDefaultTemplate({ status: event.target.value as RecipeTaskStatus })}>
                  {statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
                </select>
              </label>
              <label className="field-block">
                <span>Срок, дней</span>
                <input type="number" min={1} max={365} value={taskDefaultTemplate.deadlineDays} onChange={(event) => updateTaskDefaultTemplate({ deadlineDays: Number(event.target.value) })} />
              </label>
              <label className="field-block">
                <span>Ответственный</span>
                <input value={taskDefaultTemplate.assigneeEmail} onChange={(event) => updateTaskDefaultTemplate({ assigneeEmail: event.target.value })} placeholder={authUser.email} />
              </label>
              <label className="field-block">
                <span>Помощники</span>
                <input value={taskDefaultTemplate.helperEmailsText} onChange={(event) => updateTaskDefaultTemplate({ helperEmailsText: event.target.value })} placeholder="email, email" />
              </label>
            </div>
            <label className="field-block">
              <span>Шаблон описания</span>
              <textarea value={taskDefaultTemplate.descriptionTemplate} onChange={(event) => updateTaskDefaultTemplate({ descriptionTemplate: event.target.value })} placeholder="Доступны: {item}, {raw}, {mod}" />
            </label>
            <div className="inline-actions">
              <button type="button" onClick={persistTaskDefaultTemplate}>Сохранить шаблон</button>
              <button type="button" className="ghost-button" onClick={() => setTaskDefaultTemplate(defaultTaskTemplate)}>Сбросить</button>
            </div>
          </div>
        ) : null}
        {isCreating ? (
          <div className="modal-backdrop task-editor-backdrop" onMouseDown={(event) => event.stopPropagation()}>
            <div className={`modal task-edit-modal task-editor-drawer ${editorExpanded ? 'is-expanded' : ''}`} role="dialog" aria-modal="true" aria-label="Создание задачи" onMouseDown={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h2>Новая задача</h2>
                  <span className="modal-subtitle">{activeParentId ? 'Подзадача' : 'Корневая задача'}</span>
                </div>
                <div className="inline-actions">
                  <button type="button" className="ghost-button" onClick={() => setEditorExpanded((value) => !value)}>{editorExpanded ? 'Компактно' : 'Развернуть'}</button>
                  <button type="button" className="ghost-button" onClick={() => { setIsCreating(false); setEditorExpanded(false); }}>Закрыть</button>
                </div>
              </div>
              <div className="settings-modal-body">
                {renderTaskForm(createForm, 'create', updateCreateForm, submitCreate, 'Создать', <button type="button" className="ghost-button" onClick={() => { setIsCreating(false); setEditorExpanded(false); }}>Отмена</button>)}
              </div>
            </div>
          </div>
        ) : null}
        <div className="task-status-tabs" role="tablist" aria-label="Статусы задач">
          <button type="button" className={taskStatusTab === 'all' ? 'is-active' : ''} onClick={() => setTaskStatusTab('all')}>Все <span>{visibleTasks.length}</span></button>
          {statuses.map((status) => <button type="button" key={status.id} className={taskStatusTab === status.id ? 'is-active' : ''} onClick={() => setTaskStatusTab(status.id)}>{status.label} <span>{sortedTasksForStatus(status.id).length}</span></button>)}
        </div>
        <div className="task-board" aria-label="recipe-tasks-board">
          {statuses.map((status) => {
            if (taskStatusTab !== 'all' && taskStatusTab !== status.id) return null;
            const columnTasks = sortedTasksForStatus(status.id);
            return (
              <section key={status.id} className="task-column" aria-label={`task-column-${status.id}`} onDragOver={allowDrop} onDrop={(event) => {
                event.preventDefault();
                void dropTask(status.id);
              }}>
                <div className="task-column-head">
                  <h3>{status.label}</h3>
                  {status.id === 'done' ? (
                    <button type="button" className="ghost-button task-clear-done-button" disabled={!columnTasks.length} onClick={() => void clearDoneTasks(columnTasks)}>Очистить все задачи</button>
                  ) : null}
                  <span>{columnTasks.length}</span>
                </div>
                <div className="task-column-list">
                  {columnTasks.map((task) => renderTaskCard(task))}
                  {!columnTasks.length ? <div className="task-empty-column">Пусто</div> : null}
                </div>
              </section>
            );
          })}
        </div>
        {renderEditModal()}
        </IconSurfaceSettingsHost>
      </Panel>
    </div>
  );
}
