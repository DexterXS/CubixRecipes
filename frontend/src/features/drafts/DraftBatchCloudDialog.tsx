import { useState } from 'react';
import type { RecipeDraftTemplate } from '../../types';
import type { DraftExportPlan } from '../../services/api/draftAlternatives';
import { cloudDraftExportMode } from './draftExport';
import './DraftAlternativesPanel.css';

interface Props {
  templates: RecipeDraftTemplate[];
  plan: DraftExportPlan;
  filename: string;
  busy: boolean;
  invalidFilename: boolean;
  error?: string | null;
  onFilenameChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function DraftBatchCloudDialog({templates,plan,filename,busy,invalidFilename,error,onFilenameChange,onClose,onSubmit}: Props) {
  const [previewOpen,setPreviewOpen]=useState(false);
  const names=templates.slice(0,3).map(template=>template.name).join(', ');
  const extraCount=Math.max(0,templates.length-3);
  const newFile=cloudDraftExportMode(plan)==='fail';
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form className="modal cloud-save-modal draft-batch-cloud-modal" role="dialog" aria-modal="true" aria-label="draft-batch-cloud-save"
        onClick={event=>event.stopPropagation()} onSubmit={event=>{event.preventDefault();onSubmit()}}>
        <div className="modal-header">
          <div>
            <h2>Добавить рецепты в облако</h2>
            <span className="modal-subtitle">Выбрано рецептов: {templates.length}. {newFile?'Создаётся отдельный файл с удалением старых крафтов.':'Добавление выполняется в конец .zs файла.'}</span>
          </div>
          <button type="button" className="ghost-button" disabled={busy} onClick={onClose}>Закрыть</button>
        </div>
        <div className="settings-modal-body">
          <label className="field-block">
            <span>Имя .zs файла</span>
            <input aria-label="draft-batch-cloud-filename" autoFocus disabled={busy} value={filename}
              onChange={event=>onFilenameChange(event.target.value)} placeholder="drafts_export.zs"/>
          </label>
          <div className="cloud-save-preview"><span>Рецепты</span><strong>{names}{extraCount ? ` и ещё ${extraCount}` : ''}</strong></div>
          {newFile && <div className="inline-hint inline-hint-warning">
            {plan.removal_count>0?`Подтверждённых сервером команд удаления: ${plan.removal_count}.`:'В скрипте уже есть команды удаления.'} Используйте новое имя файла; дописывать команды удаления в существующий скрипт нельзя. На игровом сервере рецепты ещё не изменяются.
          </div>}
          <details className="draft-export-confirmation" onToggle={event=>setPreviewOpen(event.currentTarget.open)}>
            <summary>Точный текст .zs</summary>
            {previewOpen && <pre>{plan.sourceText}</pre>}
          </details>
          {error && <div className="inline-hint inline-hint-warning">{error}</div>}
          <div className="inline-actions cloud-save-actions">
            <button type="button" className="ghost-button" disabled={busy} onClick={onClose}>Отмена</button>
            <button type="submit" disabled={busy || invalidFilename}>{busy?'Сохраняем…':'Добавить в облако'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
