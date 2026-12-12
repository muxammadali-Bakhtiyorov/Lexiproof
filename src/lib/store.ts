import { supabase, isSupabaseConfigured } from './supabase';

export interface UserRecord {
  telegram_id: number;
  username: string;
  first_name: string;
  role: 'tutor' | 'student';
  invite_code?: string;
}

export interface FlashcardRecord {
  id: string;
  student_id: number;
  assignment_id?: string | null;
  word_or_structure: string;
  pos_or_grammar_tag: string;
  category: 'Vocabulary' | 'Structure';
  definition: string;
  context_sentence: string;
  usage_note: string;
  mastery_level: number;
  next_review_at: string;
}

export interface AssignmentRecord {
  id: string;
  tutor_id: number;
  student_id?: number | null;
  title: string;
  homework_type: string;
  verification_mode: string;
  source_text_or_prompt: string;
  generated_questions: any[];
  status: 'active' | 'completed';
  created_at: string;
}

export interface SubmissionRecord {
  id: string;
  assignment_id: string;
  student_id: number;
  essay_text?: string;
  extracted_spot_checks?: any[];
  defense_answers?: string[];
  quiz_score?: number;
  voice_transcript?: string;
  ai_evaluation?: any;
  readiness_score: number;
  submitted_at: string;
  assignments?: { title: string };
  users?: { first_name: string; username: string };
}

interface BotSession {
  telegram_id: number;
  step: string;
  draft_data: any;
}

// Pre-seeded academic preview store (used only when Supabase env vars are not yet configured)
const mem = {
  users: new Map<number, UserRecord>([
    [12345678, { telegram_id: 12345678, username: 'alex_miller', first_name: 'Alex Miller', role: 'student' }],
    [87654321, { telegram_id: 87654321, username: 'prof_elena', first_name: 'Dr. Elena Vance', role: 'tutor', invite_code: 'vance_hum204' }],
  ]),
  tutorStudents: [
    { tutor_id: 87654321, student_id: 12345678 },
  ],
  assignments: [
    {
      id: 'assign-1',
      tutor_id: 87654321,
      student_id: null,
      title: 'Urban Transit & Public Space Policy',
      homework_type: 'essay_prompt',
      verification_mode: 'both',
      source_text_or_prompt: 'Some municipalities are closing historic city centres to private vehicles. To what extent do the environmental and social benefits outweigh the commercial risks?',
      generated_questions: [
        {
          question: 'Why open the concession sentence with "Admittedly"?',
          options: ['To dismiss counterarguments', 'To acknowledge a valid objection before refuting it', 'To introduce statistical evidence'],
          correctAnswer: 'To acknowledge a valid objection before refuting it',
        },
      ],
      status: 'active',
      created_at: new Date(Date.now() - 86400000).toISOString(),
    },
  ] as AssignmentRecord[],
  submissions: [
    {
      id: 'sub-1',
      assignment_id: 'assign-1',
      student_id: 12345678,
      essay_text:
        'Restricting private cars would make city centres considerably safer and cleaner. Admittedly, shop owners may fear losing customers who prefer to drive. However, streets that are pleasant to walk in tend to attract more visitors, not fewer. This suggests that the economic risk is smaller than it first appears.',
      extracted_spot_checks: [
        {
          word_or_structure: 'Admittedly',
          category: 'Structure',
          pos_or_grammar_tag: 'concessive adverb',
          definition: 'used to acknowledge that something is true before making a contrasting point',
          context_sentence: 'Admittedly, shop owners may fear losing customers who prefer to drive.',
        },
        {
          word_or_structure: 'tend to attract',
          category: 'Vocabulary',
          pos_or_grammar_tag: 'hedging verb phrase',
          definition: 'usually draw or bring in, avoiding an absolute overgeneralisation',
          context_sentence: 'Streets that are pleasant to walk in tend to attract more visitors, not fewer.',
        },
      ],
      defense_answers: [],
      quiz_score: 90,
      ai_evaluation: {
        thesis_argumentation: 86,
        coherence_cohesion: 79,
        lexical_depth: 89,
        grammar_accuracy: 85,
        overall_score: 85,
        authorship_confidence: 92,
        feedback_summary:
          'Strong concession-rebuttal structure and measured hedging. Clarify the antecedent of "This" in the final sentence to sharpen cohesion.',
        defense_questions: [
          {
            marked_phrase: 'Admittedly',
            question: 'Why open this sentence with “Admittedly”? What does it prepare the reader for?',
          },
          {
            marked_phrase: 'tend to attract',
            question: 'Why use “tend to attract” rather than the simpler “attract”?',
          },
          {
            marked_phrase: 'This',
            question: 'What exactly does “This” refer to? Rewrite it if a reader could be unsure.',
          },
        ],
      },
      readiness_score: 85,
      submitted_at: new Date(Date.now() - 43200000).toISOString(),
    },
  ] as SubmissionRecord[],
  flashcards: [
    {
      id: 'fc-1',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'mitigate',
      pos_or_grammar_tag: 'verb',
      category: 'Vocabulary',
      definition: 'to make a problem or negative effect less severe',
      context_sentence: 'Planting street trees can mitigate the effects of summer heat.',
      usage_note: 'Takes a problem as its object: mitigate the impact, the risk, or the damage.',
      mastery_level: 1,
      next_review_at: new Date().toISOString(),
    },
    {
      id: 'fc-2',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'detrimental',
      pos_or_grammar_tag: 'adjective',
      category: 'Vocabulary',
      definition: 'tending to cause harm or damage',
      context_sentence: 'Extended screen exposure may be detrimental to adolescent sleep quality.',
      usage_note: 'Always followed by “to”. More precise than “bad” in formal essays.',
      mastery_level: 2,
      next_review_at: new Date().toISOString(),
    },
    {
      id: 'fc-3',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'allocate',
      pos_or_grammar_tag: 'verb',
      category: 'Vocabulary',
      definition: 'to distribute resources, funding, or time for a specific purpose',
      context_sentence: 'Municipalities should allocate greater funding to public libraries.',
      usage_note: 'Pattern: allocate [resource] to [recipient/purpose].',
      mastery_level: 0,
      next_review_at: new Date().toISOString(),
    },
    {
      id: 'fc-4',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'Not only … but also …',
      pos_or_grammar_tag: 'emphasis inversion',
      category: 'Structure',
      definition: 'links two balanced ideas while giving greater weight to the second',
      context_sentence: 'Not only does cycling reduce congestion, but it also improves cardiovascular health.',
      usage_note: 'When “Not only” begins the sentence, invert the subject and auxiliary verb.',
      mastery_level: 1,
      next_review_at: new Date().toISOString(),
    },
    {
      id: 'fc-5',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'Were + subject + to …',
      pos_or_grammar_tag: 'formal conditional',
      category: 'Structure',
      definition: 'an inverted conditional used to examine a hypothetical policy or scenario',
      context_sentence: 'Were transit fares to be halved, more commuters would abandon private cars.',
      usage_note: 'Use sparingly; one inverted conditional per essay reads naturally.',
      mastery_level: 0,
      next_review_at: new Date().toISOString(),
    },
    {
      id: 'fc-6',
      student_id: 12345678,
      assignment_id: 'assign-1',
      word_or_structure: 'The more …, the more …',
      pos_or_grammar_tag: 'correlative comparison',
      category: 'Structure',
      definition: 'expresses two proportional changes happening together',
      context_sentence: 'The more accessible a transit network is, the more residents rely on it.',
      usage_note: 'Keep both clauses parallel in grammatical structure.',
      mastery_level: 3,
      next_review_at: new Date().toISOString(),
    },
  ] as FlashcardRecord[],
  botSessions: new Map<number, BotSession>(),
};

export async function getUser(telegramId: number): Promise<UserRecord | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.from('users').select('*').eq('telegram_id', telegramId).single();
    return data as UserRecord | null;
  }
  return mem.users.get(telegramId) || null;
}

export async function upsertUser(user: UserRecord): Promise<UserRecord> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('users').upsert(user).select().single();
    if (error) throw new Error(error.message);
    return data as UserRecord;
  }
  const existing = mem.users.get(user.telegram_id);
  const merged = { ...existing, ...user };
  mem.users.set(user.telegram_id, merged);
  return merged;
}

export async function findTutorByInvite(inviteCode: string): Promise<UserRecord | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('users')
      .select('*')
      .eq('invite_code', inviteCode)
      .eq('role', 'tutor')
      .single();
    return data as UserRecord | null;
  }
  for (const u of mem.users.values()) {
    if (u.role === 'tutor' && u.invite_code === inviteCode) return u;
  }
  return null;
}

export async function linkTutorStudent(tutorId: number, studentId: number) {
  if (isSupabaseConfigured && supabase) {
    await supabase.from('tutor_students').upsert({ tutor_id: tutorId, student_id: studentId }, { onConflict: 'tutor_id,student_id' });
    return;
  }
  if (!mem.tutorStudents.some((x) => x.tutor_id === tutorId && x.student_id === studentId)) {
    mem.tutorStudents.push({ tutor_id: tutorId, student_id: studentId });
  }
}

export async function getLinkedTutors(studentId: number) {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('tutor_students')
      .select('tutor_id, users!tutor_students_tutor_id_fkey(first_name, username)')
      .eq('student_id', studentId);
    return data || [];
  }
  return mem.tutorStudents
    .filter((l) => l.student_id === studentId)
    .map((l) => {
      const t = mem.users.get(l.tutor_id);
      return { tutor_id: l.tutor_id, users: t ? { first_name: t.first_name, username: t.username } : null };
    });
}

export async function getLinkedStudents(tutorId: number) {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('tutor_students')
      .select('student_id, users!tutor_students_student_id_fkey(telegram_id, first_name, username)')
      .eq('tutor_id', tutorId);
    return data || [];
  }
  return mem.tutorStudents
    .filter((l) => l.tutor_id === tutorId)
    .map((l) => {
      const s = mem.users.get(l.student_id);
      const latestSub = mem.submissions.find((sub) => sub.student_id === l.student_id);
      return {
        student_id: l.student_id,
        users: s ? { telegram_id: s.telegram_id, first_name: s.first_name, username: s.username } : null,
        latest_score: latestSub?.readiness_score ?? null,
      };
    });
}

export async function getStudentAssignments(studentId: number): Promise<AssignmentRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('assignments')
      .select('*')
      .or(`student_id.eq.${studentId},student_id.is.null`)
      .order('created_at', { ascending: false });
    return (data || []) as AssignmentRecord[];
  }
  return mem.assignments.filter((a) => a.student_id === studentId || a.student_id == null);
}

export async function getTutorAssignments(tutorId: number): Promise<AssignmentRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('assignments')
      .select('*')
      .eq('tutor_id', tutorId)
      .order('created_at', { ascending: false });
    return (data || []) as AssignmentRecord[];
  }
  return mem.assignments.filter((a) => a.tutor_id === tutorId);
}

export async function createAssignment(assignment: Omit<AssignmentRecord, 'id' | 'created_at'>): Promise<AssignmentRecord> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('assignments').insert(assignment).select().single();
    if (error) throw new Error(error.message);
    return data as AssignmentRecord;
  }
  const created: AssignmentRecord = {
    ...assignment,
    id: `assign-${Date.now()}`,
    created_at: new Date().toISOString(),
  };
  mem.assignments.unshift(created);
  return created;
}

export async function getStudentSubmissions(studentId: number): Promise<SubmissionRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('submissions')
      .select('*, assignments(title)')
      .eq('student_id', studentId)
      .order('submitted_at', { ascending: false });
    return (data || []) as SubmissionRecord[];
  }
  return mem.submissions
    .filter((s) => s.student_id === studentId)
    .map((s) => ({
      ...s,
      assignments: { title: mem.assignments.find((a) => a.id === s.assignment_id)?.title || 'Essay Assignment' },
    }));
}

export async function getTutorSubmissions(tutorId: number): Promise<SubmissionRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data: assignments } = await supabase.from('assignments').select('id').eq('tutor_id', tutorId);
    const ids = (assignments || []).map((a: any) => a.id);
    if (!ids.length) return [];
    const { data } = await supabase
      .from('submissions')
      .select('*, assignments(title), users(first_name, username)')
      .in('assignment_id', ids)
      .order('submitted_at', { ascending: false });
    return (data || []) as SubmissionRecord[];
  }
  const tutorAssignIds = new Set(mem.assignments.filter((a) => a.tutor_id === tutorId).map((a) => a.id));
  return mem.submissions
    .filter((s) => tutorAssignIds.has(s.assignment_id))
    .map((s) => {
      const u = mem.users.get(s.student_id);
      const a = mem.assignments.find((x) => x.id === s.assignment_id);
      return {
        ...s,
        assignments: { title: a?.title || 'Essay Assignment' },
        users: u ? { first_name: u.first_name, username: u.username } : { first_name: 'Student', username: '' },
      };
    });
}

export async function createSubmission(sub: Omit<SubmissionRecord, 'id' | 'submitted_at'>): Promise<SubmissionRecord> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('submissions').insert(sub).select().single();
    if (error) throw new Error(error.message);
    return data as SubmissionRecord;
  }
  const created: SubmissionRecord = {
    ...sub,
    id: `sub-${Date.now()}`,
    submitted_at: new Date().toISOString(),
  };
  mem.submissions.unshift(created);
  return created;
}

export async function updateSubmissionDefense(submissionId: string, answers: string[], defenseEval: any) {
  if (isSupabaseConfigured && supabase) {
    const { data: existing } = await supabase.from('submissions').select('ai_evaluation').eq('id', submissionId).single();
    const mergedEval = { ...(existing?.ai_evaluation || {}), written_defense: defenseEval };
    const { error } = await supabase
      .from('submissions')
      .update({ defense_answers: answers, ai_evaluation: mergedEval })
      .eq('id', submissionId);
    if (error) throw new Error(error.message);
    return;
  }
  const found = mem.submissions.find((s) => s.id === submissionId);
  if (found) {
    found.defense_answers = answers;
    found.ai_evaluation = { ...(found.ai_evaluation || {}), written_defense: defenseEval };
  }
}

export async function getStudentFlashcards(studentId: number): Promise<FlashcardRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('flashcards')
      .select('*')
      .eq('student_id', studentId)
      .order('next_review_at', { ascending: true });
    return (data || []) as FlashcardRecord[];
  }
  return mem.flashcards.filter((f) => f.student_id === studentId);
}

export async function addFlashcard(card: Omit<FlashcardRecord, 'id' | 'next_review_at'>): Promise<FlashcardRecord> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('flashcards').insert(card).select().single();
    if (error) throw new Error(error.message);
    return data as FlashcardRecord;
  }
  const created: FlashcardRecord = {
    ...card,
    id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    next_review_at: new Date().toISOString(),
  };
  mem.flashcards.unshift(created);
  return created;
}

export async function updateFlashcardMastery(flashcardId: string, action: 'again' | 'good' | 'mastered' | 'restore', explicitLevel?: number) {
  if (isSupabaseConfigured && supabase) {
    const { data: card } = await supabase.from('flashcards').select('*').eq('id', flashcardId).single();
    if (!card) return null;
    let newMastery = card.mastery_level || 0;
    if (action === 'restore' && typeof explicitLevel === 'number') newMastery = explicitLevel;
    else if (action === 'again') newMastery = Math.max(0, newMastery - 1);
    else if (action === 'good') newMastery = Math.min(4, newMastery + 1);
    else if (action === 'mastered') newMastery = 5;

    const nextReview = new Date();
    if (action === 'again') nextReview.setHours(nextReview.getHours() + 4);
    else nextReview.setDate(nextReview.getDate() + (action === 'mastered' ? 30 : 3));

    await supabase
      .from('flashcards')
      .update({ mastery_level: newMastery, next_review_at: nextReview.toISOString() })
      .eq('id', flashcardId);
    return newMastery;
  }

  const card = mem.flashcards.find((f) => f.id === flashcardId);
  if (!card) return null;
  if (action === 'restore' && typeof explicitLevel === 'number') card.mastery_level = explicitLevel;
  else if (action === 'again') card.mastery_level = Math.max(0, card.mastery_level - 1);
  else if (action === 'good') card.mastery_level = Math.min(4, card.mastery_level + 1);
  else if (action === 'mastered') card.mastery_level = 5;

  const nextReview = new Date();
  if (action === 'again') nextReview.setHours(nextReview.getHours() + 4);
  else nextReview.setDate(nextReview.getDate() + (action === 'mastered' ? 30 : 3));
  card.next_review_at = nextReview.toISOString();
  return card.mastery_level;
}

export async function getBotSession(telegramId: number): Promise<BotSession | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.from('bot_sessions').select('*').eq('telegram_id', telegramId).single();
    return data as BotSession | null;
  }
  return mem.botSessions.get(telegramId) || null;
}

export async function setBotSession(telegramId: number, step: string | null, draftData: any = {}) {
  if (isSupabaseConfigured && supabase) {
    if (!step) {
      await supabase.from('bot_sessions').delete().eq('telegram_id', telegramId);
    } else {
      await supabase.from('bot_sessions').upsert({
        telegram_id: telegramId,
        step,
        draft_data: draftData,
        updated_at: new Date().toISOString(),
      });
    }
    return;
  }
  if (!step) mem.botSessions.delete(telegramId);
  else mem.botSessions.set(telegramId, { telegram_id: telegramId, step, draft_data: draftData });
}
