import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SubjectRule } from '../types';
import { FirebaseService, ALL_SCHOOL_CLASSES } from '../services/firebaseService';
import {
  BookOpen,
  Plus,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Search,
  Filter,
  Layers,
  Pencil,
  Lock,
  Check
} from 'lucide-react';
import { determineClassLevel, isMatchingClass } from '../utils/grading';

interface SubjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  subjectsList: SubjectRule[];
  currentClass?: string;
  initialClass?: string;
  onRefreshData: () => Promise<void> | void;
  isAdmin?: boolean;
  classesList?: string[];
}

const EDUCATION_LEVEL_OPTIONS = [
  { value: 'Kindergarten', label: 'Kindergarten / Early Years (KG 1 - 2)' },
  { value: 'Nursery', label: 'Nursery (Nursery 1 - 3)' },
  { value: 'LowerPrimary', label: 'Lower Primary (Primary 1 - 3)' },
  { value: 'UpperPrimary', label: 'Upper Primary (Primary 4 - 6)' },
  { value: 'JuniorSecondary', label: 'Junior Secondary (JSS 1 - 3)' },
  { value: 'SeniorSecondary', label: 'Senior Secondary (SS 1 - 3)' }
];

function getRuleRowKey(subj: SubjectRule, idx?: number): string {
  if (subj.id) return subj.id;
  return `${subj.Level}_${subj.Class || 'tier'}_${subj.SubjectName}${idx !== undefined ? `_${idx}` : ''}`;
}

export const SubjectManagerModal: React.FC<SubjectManagerModalProps> = ({
  isOpen,
  onClose,
  subjectsList,
  currentClass,
  initialClass,
  onRefreshData,
  isAdmin = false,
  classesList
}) => {
  const availableClasses = classesList && classesList.length > 0 ? classesList : ALL_SCHOOL_CLASSES;
  const rawInitial = currentClass || initialClass || availableClasses[0] || 'Primary 1';
  const effectiveClass =
    rawInitial.trim().toLowerCase() === 'admin'
      ? availableClasses[0] || 'Primary 1'
      : rawInitial;

  const [activeTab, setActiveTab] = useState<'list' | 'add'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLevelFilter, setSelectedLevelFilter] = useState<string>(
    effectiveClass ? determineClassLevel(effectiveClass) : 'all'
  );

  // New Subject Form
  const [newSubjectName, setNewSubjectName] = useState('');
  const [targetLevel, setTargetLevel] = useState<string>(
    effectiveClass ? determineClassLevel(effectiveClass) : 'LowerPrimary'
  );
  const [targetSpecificClass, setTargetSpecificClass] = useState<string>(effectiveClass || '');
  const [isClassSpecific, setIsClassSpecific] = useState<boolean>(!isAdmin);
  const [newIsCore, setNewIsCore] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Delete confirmation & state (row-keyed instead of subject name so other tiers aren't locked)
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // Rename / Edit state
  const [editingRuleKey, setEditingRuleKey] = useState<string | null>(null);
  const [editSubjectName, setEditSubjectName] = useState('');
  const [editIsCore, setEditIsCore] = useState<boolean>(true);
  const [editMigrateScores, setEditMigrateScores] = useState<boolean>(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isSyncingJss, setIsSyncingJss] = useState(false);

  // Enforce non-admin scope lock whenever role or effective class changes
  useEffect(() => {
    if (!isAdmin) {
      setIsClassSpecific(true);
      setTargetSpecificClass(effectiveClass);
    }
  }, [isAdmin, effectiveClass]);

  const canModifyRule = (subj: SubjectRule): boolean => {
    if (isAdmin) return true;
    return Boolean(subj.Class && isMatchingClass(subj.Class, effectiveClass));
  };

  const hasMisassignedJssRules = useMemo(() => {
    const ssOnlyNames = new Set([
      'biology',
      'chemistry',
      'physics',
      'economics',
      'financial accounting / commerce',
      'literature in english',
      'government',
      'further mathematics',
      'computer studies / data processing',
      'general mathematics'
    ]);
    return subjectsList.some((s) => {
      const lvl = (s.Level || '').trim().toLowerCase().replace(/[\s._-]/g, '');
      const clsLvl = s.Class ? determineClassLevel(s.Class) : null;
      const nameLower = (s.SubjectName || '').trim().toLowerCase();
      if (!s.Class && lvl === 'secondary') return true;
      if (clsLvl === 'JuniorSecondary' && lvl !== 'juniorsecondary') return true;
      if ((lvl === 'juniorsecondary' || clsLvl === 'JuniorSecondary') && ssOnlyNames.has(nameLower)) return true;
      return false;
    });
  }, [subjectsList]);

  // Filtered list
  const filteredSubjects = useMemo(() => {
    return subjectsList.filter((s) => {
      const matchSearch =
        s.SubjectName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.Level && s.Level.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.Class && s.Class.toLowerCase().includes(searchQuery.toLowerCase()));

      if (!matchSearch) return false;

      if (selectedLevelFilter === 'all') return true;
      if (selectedLevelFilter === 'class_specific') return Boolean(s.Class);

      const sLevel = (s.Level || '').toLowerCase();
      const filterLevel = selectedLevelFilter.toLowerCase();
      if (sLevel === filterLevel) return true;
      if (s.Class && (s.Class.toLowerCase() === filterLevel || determineClassLevel(s.Class).toLowerCase() === filterLevel)) {
        return true;
      }
      return false;
    });
  }, [subjectsList, searchQuery, selectedLevelFilter]);

  if (!isOpen) return null;

  const handleExportJssCurriculum = async () => {
    if (!isAdmin) return;
    setIsSyncingJss(true);
    setFeedback(null);
    try {
      const res = await FirebaseService.exportJuniorSecondaryCurriculum();
      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        await onRefreshData();
      } else {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to sync Junior Secondary curriculum.' });
    } finally {
      setIsSyncingJss(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const scopedToClass = !isAdmin ? true : isClassSpecific;
    const chosenClass = !isAdmin ? effectiveClass : targetSpecificClass;

    if (!isAdmin && (!scopedToClass || !isMatchingClass(chosenClass, effectiveClass))) {
      setFeedback({
        type: 'error',
        message: 'Only administrators can add tier-wide subjects. You can add subjects only for your assigned class.'
      });
      return;
    }

    const name = newSubjectName.trim();
    if (!name) {
      setFeedback({ type: 'error', message: 'Please enter a subject name.' });
      return;
    }

    // Check duplicate in exact target scope
    const exists = subjectsList.some(
      (s) =>
        s.SubjectName.trim().toLowerCase() === name.toLowerCase() &&
        (scopedToClass
          ? Boolean(s.Class && isMatchingClass(s.Class, chosenClass))
          : !s.Class && s.Level?.toLowerCase() === targetLevel.toLowerCase())
    );

    if (exists) {
      setFeedback({
        type: 'error',
        message: `Subject "${name}" already exists in ${scopedToClass ? chosenClass : targetLevel}.`
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await FirebaseService.addSubject({
        SubjectName: name,
        Level: scopedToClass ? determineClassLevel(chosenClass) : targetLevel,
        Class: scopedToClass ? chosenClass : undefined,
        isCore: newIsCore
      });

      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        setNewSubjectName('');
        setNewIsCore(true);
        await onRefreshData();
        setTimeout(() => {
          setActiveTab('list');
          setFeedback(null);
        }, 1200);
      } else {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to add subject' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSubject = async (subject: SubjectRule, rowKey: string) => {
    if (!canModifyRule(subject)) {
      setFeedback({
        type: 'error',
        message: 'Only administrators can delete tier-wide subjects or subjects in other classes.'
      });
      setConfirmDeleteKey(null);
      return;
    }

    setDeletingKey(rowKey);
    setFeedback(null);

    try {
      const res = await FirebaseService.deleteSubject(
        subject.SubjectName,
        subject.Level,
        subject.Class,
        subject.id
      );
      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        setConfirmDeleteKey(null);
        if (editingRuleKey === rowKey) {
          setEditingRuleKey(null);
        }
        await onRefreshData();
      } else {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to remove subject' });
    } finally {
      setDeletingKey(null);
    }
  };

  const handleStartEdit = (subj: SubjectRule, rowKey: string) => {
    if (!canModifyRule(subj)) {
      setFeedback({
        type: 'error',
        message: 'Only administrators can rename or modify tier-wide subjects.'
      });
      return;
    }
    setConfirmDeleteKey(null);
    setFeedback(null);
    setEditingRuleKey(rowKey);
    setEditSubjectName(subj.SubjectName);
    setEditIsCore(subj.isCore !== false);
    setEditMigrateScores(true);
  };

  const handleSaveEdit = async (subj: SubjectRule) => {
    if (!canModifyRule(subj)) {
      setFeedback({
        type: 'error',
        message: 'Only administrators can rename or modify tier-wide subjects.'
      });
      return;
    }

    const trimmedNewName = editSubjectName.trim();
    if (!trimmedNewName) {
      setFeedback({ type: 'error', message: 'Subject name cannot be empty.' });
      return;
    }

    setIsSavingEdit(true);
    setFeedback(null);

    try {
      const res = await FirebaseService.renameSubject({
        id: subj.id,
        oldSubjectName: subj.SubjectName,
        newSubjectName: trimmedNewName,
        level: subj.Level || (subj.Class ? determineClassLevel(subj.Class) : 'LowerPrimary'),
        className: subj.Class,
        isCore: editIsCore,
        isExcluded: subj.isExcluded,
        migrateScores: editMigrateScores
      });

      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        setEditingRuleKey(null);
        await onRefreshData();
      } else {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update subject' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col h-[85vh] max-h-[750px] min-h-0 my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex items-center justify-between border-b border-slate-700 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-pink-500/20 border border-pink-400/30 flex items-center justify-center text-pink-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight text-white flex items-center gap-2">
                Curriculum Subjects Management
                {effectiveClass && !isAdmin && (
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-pink-400/20 text-pink-300 border border-pink-400/30">
                    {effectiveClass}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-300">
                {isAdmin
                  ? 'Add, rename, configure electives, or remove subjects synced directly to Firebase'
                  : `View curriculum subjects and manage class-specific additions for ${effectiveClass}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-5 pt-3 shrink-0 gap-2">
          <button
            onClick={() => {
              setActiveTab('list');
              setFeedback(null);
            }}
            className={`pb-2.5 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'list'
                ? 'border-pink-500 text-pink-700 bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Active Subjects List ({subjectsList.length})</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('add');
              setFeedback(null);
            }}
            className={`pb-2.5 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'add'
                ? 'border-pink-500 text-pink-700 bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isAdmin ? 'Add New Subject' : `Add Subject (${effectiveClass})`}</span>
          </button>
        </div>

        {/* Non-admin role info bar */}
        {!isAdmin && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-700 flex items-center gap-2 shrink-0">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              Tier-wide curriculum subjects are managed by the Administrator. You can add, rename, or remove class-specific subjects for <strong>{effectiveClass}</strong>.
            </span>
          </div>
        )}

        {/* Feedback Alert */}
        {feedback && (
          <div
            className={`mx-5 mt-3 p-3 rounded-xl text-xs flex items-center gap-2 shrink-0 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-semibold">{feedback.message}</span>
          </div>
        )}

        {/* Tab 1: Subject List */}
        {activeTab === 'list' && (
          <div className="p-4 sm:p-5 flex-1 min-h-0 flex flex-col space-y-3 overflow-hidden">
            {/* Filters Bar */}
            <div className="shrink-0 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search subject by name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-pink-500"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={selectedLevelFilter}
                  onChange={(e) => setSelectedLevelFilter(e.target.value)}
                  className="text-xs px-2.5 py-2 border border-slate-200 rounded-xl bg-white text-slate-700 font-semibold focus:outline-hidden focus:ring-2 focus:ring-pink-500"
                >
                  <option value="all">All Levels & Classes</option>
                  <option value="class_specific">Class-Specific Additions Only</option>
                  <option value="Kindergarten">Kindergarten (KG 1 - 2)</option>
                  <option value="Nursery">Nursery (1 - 3)</option>
                  <option value="LowerPrimary">Lower Primary (1 - 3)</option>
                  <option value="UpperPrimary">Upper Primary (4 - 6)</option>
                  <option value="JuniorSecondary">Junior Secondary (JSS)</option>
                  <option value="SeniorSecondary">Senior Secondary (SS)</option>
                </select>
              </div>
            </div>

            {isAdmin && (selectedLevelFilter === 'JuniorSecondary' || hasMisassignedJssRules) && (
              <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-pink-50 border border-pink-200 text-xs">
                <span className="text-pink-900 font-medium">
                  {hasMisassignedJssRules
                    ? 'Legacy/misassigned Senior Secondary rules affecting JSS 1–3 were detected.'
                    : 'Ensure JSS 1, JSS 2, and JSS 3 are exported and mapped to Junior Secondary subjects.'}
                </span>
                <button
                  type="button"
                  onClick={handleExportJssCurriculum}
                  disabled={isSyncingJss}
                  className="px-3 py-1.5 rounded-lg bg-pink-500 hover:bg-pink-600 text-slate-950 font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSyncingJss ? 'Syncing JSS...' : 'Export & Map JSS 1–3 to Junior Secondary'}
                </button>
              </div>
            )}

            {/* List */}
            <div className="flex-1 min-h-0 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overscroll-contain">
              {filteredSubjects.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No subjects found matching the criteria.
                </div>
              ) : (
                filteredSubjects.map((subj, idx) => {
                  const rowKey = getRuleRowKey(subj, idx);
                  const allowed = canModifyRule(subj);
                  const isEditing = editingRuleKey === rowKey;
                  const isConfirmingDelete = confirmDeleteKey === rowKey;

                  return (
                    <div key={rowKey} className="p-3 sm:px-4 hover:bg-slate-50 transition-colors group">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-pink-50 text-pink-700 font-mono text-[11px] font-bold flex items-center justify-center border border-pink-200 shrink-0">
                            {idx + 1}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{subj.SubjectName}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                                {subj.Level}
                              </span>
                              {subj.Class && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-pink-50 text-pink-700 border border-pink-200 font-bold">
                                  Class: {subj.Class}
                                </span>
                              )}
                              {subj.isCore === false && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                                  Elective
                                </span>
                              )}
                              {subj.isExcluded && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                                  Excluded
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {allowed ? (
                            isConfirmingDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubject(subj, rowKey)}
                                  disabled={deletingKey === rowKey}
                                  className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {deletingKey === rowKey ? 'Removing...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(subj, rowKey)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-pink-600 hover:bg-pink-50 transition-colors cursor-pointer"
                                  title="Rename / edit subject"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRuleKey(null);
                                    setConfirmDeleteKey(rowKey);
                                  }}
                                  disabled={deletingKey === rowKey}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Remove subject"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-md bg-slate-100 text-slate-500 font-semibold"
                              title="Only administrators can modify tier-wide subjects or other classes"
                            >
                              <Lock className="w-3 h-3" />
                              <span>{subj.Class ? 'Other Class' : 'Admin Only'}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Inline Rename / Edit Panel */}
                      {isEditing && (
                        <div className="mt-3 p-3 rounded-xl bg-pink-50/70 border border-pink-200 space-y-2.5">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={editSubjectName}
                              onChange={(e) => setEditSubjectName(e.target.value)}
                              placeholder="Enter new subject name..."
                              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-pink-300 bg-white text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-pink-500"
                            />
                            <select
                              value={editIsCore ? 'core' : 'elective'}
                              onChange={(e) => setEditIsCore(e.target.value === 'core')}
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-pink-300 bg-white text-slate-800 font-semibold focus:outline-hidden focus:ring-2 focus:ring-pink-500"
                            >
                              <option value="core">Core (Required)</option>
                              <option value="elective">Elective (Optional)</option>
                            </select>
                          </div>

                          {editSubjectName.trim().toLowerCase() !== subj.SubjectName.trim().toLowerCase() && (
                            <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editMigrateScores}
                                onChange={(e) => setEditMigrateScores(e.target.checked)}
                                className="rounded border-slate-300 text-pink-600 focus:ring-pink-500"
                              />
                              <span>
                                Migrate existing scores from <strong>"{subj.SubjectName}"</strong> in{' '}
                                <strong>{subj.Class || subj.Level}</strong> to the new name
                              </span>
                            </label>
                          )}

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingRuleKey(null)}
                              disabled={isSavingEdit}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(subj)}
                              disabled={isSavingEdit}
                              className="px-3 py-1.5 rounded-lg bg-pink-500 hover:bg-pink-600 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{isSavingEdit ? 'Saving...' : 'Save Changes'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Add New Subject */}
        {activeTab === 'add' && (
          <form onSubmit={handleAddSubject} className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto space-y-4 overscroll-contain">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Subject Name *
              </label>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="e.g. Further Mathematics, Hausa Language, Music..."
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-900 bg-white focus:outline-hidden focus:ring-2 focus:ring-pink-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Assignment Scope
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => isAdmin && setIsClassSpecific(false)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    !isAdmin
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-70'
                      : !isClassSpecific
                      ? 'border-pink-500 bg-pink-50/70 text-pink-900 font-bold shadow-2xs cursor-pointer'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer'
                  }`}
                >
                  <p className="font-bold flex items-center gap-1">
                    <span>Entire Academic Tier</span>
                    {!isAdmin && <Lock className="w-3 h-3" />}
                  </p>
                  <p className="text-[10px] text-slate-500 font-normal">
                    {isAdmin ? 'Apply to all classes in that stage' : 'Admin only'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setIsClassSpecific(true)}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                    isClassSpecific || !isAdmin
                      ? 'border-pink-500 bg-pink-50/70 text-pink-900 font-bold shadow-2xs'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <p className="font-bold">Specific Class Only</p>
                  <p className="text-[10px] text-slate-500 font-normal">
                    {isAdmin ? 'Add specifically to one class' : `Add to ${effectiveClass}`}
                  </p>
                </button>
              </div>
            </div>

            {isAdmin && !isClassSpecific ? (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Target Education Level *
                </label>
                <select
                  value={targetLevel}
                  onChange={(e) => setTargetLevel(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-900 bg-white font-semibold focus:outline-hidden focus:ring-2 focus:ring-pink-500"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Select Specific Class *
                </label>
                <select
                  value={isAdmin ? targetSpecificClass : effectiveClass}
                  disabled={!isAdmin}
                  onChange={(e) => isAdmin && setTargetSpecificClass(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-900 bg-white font-semibold focus:outline-hidden focus:ring-2 focus:ring-pink-500 disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {(isAdmin ? availableClasses : [effectiveClass]).map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                Requirement Status
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setNewIsCore(true)}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                    newIsCore
                      ? 'border-pink-500 bg-pink-50/70 text-pink-900 font-bold shadow-2xs'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <p className="font-bold">Core (Required)</p>
                  <p className="text-[10px] text-slate-500 font-normal">Required for class ranking</p>
                </button>
                <button
                  type="button"
                  onClick={() => setNewIsCore(false)}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                    !newIsCore
                      ? 'border-indigo-500 bg-indigo-50/70 text-indigo-900 font-bold shadow-2xs'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <p className="font-bold">Elective (Optional)</p>
                  <p className="text-[10px] text-slate-500 font-normal">Optional subset subject</p>
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-950 bg-gradient-to-r from-pink-400 via-pink-300 to-pink-400 hover:from-pink-300 hover:to-pink-500 shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSubmitting ? 'Saving to Firebase Firestore...' : 'Save Subject to Firebase'}
              </button>
            </div>
          </form>
        )}

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500 shrink-0">
          <span>Real-time sync to Firebase</span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
