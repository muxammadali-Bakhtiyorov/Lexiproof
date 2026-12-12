import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import dotenv from 'dotenv';
import { Bot, webhookCallback } from 'grammy';
import { verifyTelegramInitData } from './src/lib/telegram-auth';
import {
  analyzeAssignmentSource,
  extractEssayFromImage,
  extractEssayAndVocabulary,
  evaluateWritingDefense,
  evaluateVoiceNoteAndDefense,
} from './src/lib/gemini';
import {
  getUser,
  upsertUser,
  findTutorByInvite,
  linkTutorStudent,
  getLinkedTutors,
  getLinkedStudents,
  getStudentAssignments,
  getTutorAssignments,
  createAssignment,
  getStudentSubmissions,
  getTutorSubmissions,
  createSubmission,
  updateSubmissionDefense,
  getStudentFlashcards,
  addFlashcard,
  updateFlashcardMastery,
  getBotSession,
  setBotSession,
} from './src/lib/store';

dotenv.config();

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const PORT = 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || 'MY_BOT_TOKEN';
const BOT_USERNAME = process.env.BOT_USERNAME || 'EssayFieldNotesBot';
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || 'MY_WEBHOOK_SECRET';
const APP_URL =
  process.env.APP_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://ais-dev-klp6w5omkx7y2c4gcw4kxu-867842087281.asia-northeast1.run.app';

const isBotConfigured = Boolean(BOT_TOKEN && BOT_TOKEN !== 'MY_BOT_TOKEN');
const bot = new Bot(BOT_TOKEN);

async function safeSendMessage(chatId: number, text: string, extra?: any) {
  if (!isBotConfigured) return;
  try {
    await bot.api.sendMessage(chatId, text, extra);
  } catch (e) {
    console.error('Telegram sendMessage failed:', e);
  }
}

// ---------- Bot Commands & Flows ----------

bot.command('start', async (ctx) => {
  const telegramId = ctx.from?.id;
  const username = ctx.from?.username || '';
  const firstName = ctx.from?.first_name || 'Student';
  const text = ctx.message?.text || '';
  const payload = text.split(' ')[1];

  if (!telegramId) return;

  const existingUser = await getUser(telegramId);

  if (payload && payload.startsWith('inv_')) {
    const inviteCode = payload.replace('inv_', '');
    const tutor = await findTutorByInvite(inviteCode);

    if (tutor) {
      await upsertUser({
        telegram_id: telegramId,
        username,
        first_name: firstName,
        role: 'student',
      });
      await linkTutorStudent(tutor.telegram_id, telegramId);

      await ctx.reply(
        `Welcome ${firstName}! You are now linked with instructor *${tutor.first_name}*.\n\nOpen Essay Field Notes below to view assignments, review vocabulary flashcards, and defend your writing.`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
          },
        }
      );

      await safeSendMessage(
        tutor.telegram_id,
        `New student *${firstName}* (@${username || 'N/A'}) joined your roster via invite link.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }
  }

  if (!existingUser) {
    await ctx.reply(
      `Welcome to *Essay Field Notes*!\n\nSelect your role to get started:`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'I am a Student', callback_data: 'role_student' },
              { text: 'I am an Instructor', callback_data: 'role_tutor' },
            ],
          ],
        },
      }
    );
  } else {
    const roleLabel = existingUser.role === 'tutor' ? 'Instructor' : 'Student';
    await ctx.reply(
      `Welcome back, ${firstName}! Role: *${roleLabel}*.\n\n${existingUser.role === 'tutor' ? 'Use /newhomework to assign a prompt or PDF, or open the Mini App:' : 'Send your essay text/photo or open the Mini App:'}`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
        },
      }
    );
  }
});

bot.command('newhomework', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const user = await getUser(telegramId);
  if (user?.role !== 'tutor') {
    await ctx.reply('Only instructors can create assignments. Choose "I am an Instructor" via /start if you teach a class.');
    return;
  }
  await setBotSession(telegramId, 'awaiting_homework_material', {});
  await ctx.reply(
    'Send the assignment material now:\n\n• Paste an *essay prompt* as text, OR\n• Send a *PDF worksheet*, OR\n• Send a *photo* of a chart or prompt.',
    { parse_mode: 'Markdown' }
  );
});

bot.callbackQuery('role_student', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  await upsertUser({
    telegram_id: telegramId,
    username: ctx.from?.username || '',
    first_name: ctx.from?.first_name || 'Student',
    role: 'student',
  });

  await ctx.answerCallbackQuery({ text: 'Registered as Student' });
  await ctx.editMessageText(
    `You are registered as a *Student*.\n\nAsk your instructor for their invite link to join your class, or open the Mini App:`,
    {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
      },
    }
  );
});

bot.callbackQuery('role_tutor', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const inviteCode = `inst_${telegramId}_${Math.random().toString(36).substring(2, 7)}`;

  await upsertUser({
    telegram_id: telegramId,
    username: ctx.from?.username || '',
    first_name: ctx.from?.first_name || 'Instructor',
    role: 'tutor',
    invite_code: inviteCode,
  });

  const botName = bot.botInfo?.username || BOT_USERNAME;
  const inviteLink = `https://t.me/${botName}?start=inv_${inviteCode}`;

  await ctx.answerCallbackQuery({ text: 'Registered as Instructor' });
  await ctx.editMessageText(
    `You are registered as an *Instructor*.\n\nShare this invite link with your students:\n\`${inviteLink}\`\n\nSend /newhomework anytime to publish an essay prompt, PDF, or photo assignment.`,
    {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[{ text: 'Open Instructor Dashboard', web_app: { url: APP_URL } }]],
      },
    }
  );
});

bot.callbackQuery(/^mode_(quiz|retell|both)$/, async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const mode = ctx.match[1] as 'quiz' | 'retell' | 'both';
  const session = await getBotSession(telegramId);
  if (!session || session.step !== 'awaiting_verification_mode') {
    await ctx.answerCallbackQuery({ text: 'Session expired. Run /newhomework again.' });
    return;
  }

  await ctx.answerCallbackQuery({ text: 'Generating assignment...' });
  await ctx.editMessageText('Analyzing material with Gemini AI and generating verification questions...');

  try {
    const draft = session.draft_data;
    const buffer = Buffer.from(draft.base64Data || draft.promptText, draft.base64Data ? 'base64' : 'utf-8');
    const aiAnalysis = await analyzeAssignmentSource(buffer, draft.mimeType || 'text/plain', draft.promptText || '', draft.homeworkType);

    const assignment = await createAssignment({
      tutor_id: telegramId,
      student_id: null,
      title: aiAnalysis.suggested_title || draft.title || 'New Essay Assignment',
      homework_type: draft.homeworkType,
      verification_mode: mode,
      source_text_or_prompt: draft.promptText || aiAnalysis.summary,
      generated_questions: aiAnalysis.questions || [],
      status: 'active',
    });

    await setBotSession(telegramId, null);

    const studentLinks = await getLinkedStudents(telegramId);
    for (const link of studentLinks) {
      await safeSendMessage(
        link.student_id,
        `*New Assignment: ${assignment.title}*\n\n${assignment.source_text_or_prompt}\n\nVerification: *${mode}*\nReply here with your essay text or photo, or open the Mini App.`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
          },
        }
      );
    }

    await ctx.editMessageText(
      `Published *${assignment.title}* (${mode}) and notified ${studentLinks.length} linked student(s).`,
      { parse_mode: 'Markdown' }
    );
  } catch (err: any) {
    console.error('Error finalizing assignment:', err);
    await setBotSession(telegramId, null);
    await ctx.editMessageText(`Could not process assignment: ${err.message}`);
  }
});

async function handleStudentEssaySubmission(
  studentId: number,
  studentName: string,
  essayText: string,
  replyFn: (msg: string, extra?: any) => Promise<any>
) {
  const assignments = await getStudentAssignments(studentId);
  const assignment = assignments.find((a) => a.status === 'active') || assignments[0];

  if (!assignment) {
    await replyFn('No active assignment found yet. Ask your instructor to publish one, or open the Mini App.');
    return;
  }

  await replyFn('Analyzing your essay, extracting key vocabulary & structures into flashcards, and building your writing defense...');

  const aiResult = await extractEssayAndVocabulary(essayText, assignment.source_text_or_prompt);
  const spotChecks = aiResult.spot_checks || [];
  const defenseQuestions = aiResult.defense_questions || [];
  const evaluation = aiResult.evaluation || {};
  const overallScore = Math.round(evaluation.overall_score || 80);

  await createSubmission({
    assignment_id: assignment.id,
    student_id: studentId,
    essay_text: essayText,
    extracted_spot_checks: spotChecks,
    quiz_score: overallScore,
    ai_evaluation: { ...evaluation, defense_questions: defenseQuestions },
    readiness_score: overallScore,
  });

  for (const item of spotChecks) {
    await addFlashcard({
      student_id: studentId,
      assignment_id: assignment.id,
      word_or_structure: item.word_or_structure,
      category: item.category === 'Structure' ? 'Structure' : 'Vocabulary',
      pos_or_grammar_tag: item.pos_or_grammar_tag,
      definition: item.definition,
      context_sentence: item.context_sentence,
      usage_note: item.usage_note || '',
      mastery_level: 0,
    });
  }

  await replyFn(
    `*Essay Evaluated (${overallScore}%)*\n\n${evaluation.feedback_summary}\n\nAdded *${spotChecks.length} cards* to your Vocabulary Deck and *${defenseQuestions.length} questions* to your Writing Defense.\n\nNext: Send a short voice note explaining your main argument, or complete the Writing Defense in the Mini App.`,
    {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[{ text: 'Open Cards & Defense', web_app: { url: APP_URL } }]],
      },
    }
  );

  const tutorLinks = await getLinkedTutors(studentId);
  for (const link of tutorLinks) {
    await safeSendMessage(
      link.tutor_id,
      `Student *${studentName}* submitted an essay for *${assignment.title}*.\n\nScore: *${overallScore}%* | Authorship Confidence: *${evaluation.authorship_confidence || 85}%*\nExtracted ${spotChecks.length} flashcards.`,
      { parse_mode: 'Markdown' }
    );
  }
}

bot.on('message:document', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const session = await getBotSession(telegramId);
  if (session?.step !== 'awaiting_homework_material') return;

  try {
    const file = await ctx.api.getFile(ctx.message.document.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
    const res = await fetch(fileUrl);
    const buffer = Buffer.from(await res.arrayBuffer());

    await setBotSession(telegramId, 'awaiting_verification_mode', {
      homeworkType: 'reading_pdf',
      mimeType: ctx.message.document.mime_type || 'application/pdf',
      base64Data: buffer.toString('base64'),
      promptText: ctx.message.caption || ctx.message.document.file_name || 'Reading/Grammar PDF Worksheet',
      title: ctx.message.document.file_name?.replace(/\.pdf$/i, '') || 'PDF Assignment',
    });

    await ctx.reply('Choose verification mode for this PDF assignment:', {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Quiz Only', callback_data: 'mode_quiz' }],
          [{ text: 'Voice Defense', callback_data: 'mode_retell' }],
          [{ text: 'Both (Quiz + Voice Defense)', callback_data: 'mode_both' }],
        ],
      },
    });
  } catch (err: any) {
    await ctx.reply(`Failed to download document: ${err.message}`);
  }
});

bot.on('message:photo', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const user = await getUser(telegramId);
  const session = await getBotSession(telegramId);

  try {
    const largest = ctx.message.photo[ctx.message.photo.length - 1];
    const file = await ctx.api.getFile(largest.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
    const res = await fetch(fileUrl);
    const buffer = Buffer.from(await res.arrayBuffer());

    if (user?.role === 'tutor' && session?.step === 'awaiting_homework_material') {
      await setBotSession(telegramId, 'awaiting_verification_mode', {
        homeworkType: 'chart_photo',
        mimeType: 'image/jpeg',
        base64Data: buffer.toString('base64'),
        promptText: ctx.message.caption || 'Analyze this figure/prompt and write a structured response.',
        title: 'Visual Prompt Assignment',
      });

      await ctx.reply('Choose verification mode for this image assignment:', {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Quiz Only', callback_data: 'mode_quiz' }],
            [{ text: 'Voice Defense', callback_data: 'mode_retell' }],
            [{ text: 'Both (Quiz + Voice Defense)', callback_data: 'mode_both' }],
          ],
        },
      });
      return;
    }

    if (user?.role === 'student') {
      await ctx.reply('Reading your handwritten/printed essay image...');
      const transcribed = await extractEssayFromImage(buffer, 'image/jpeg');
      await handleStudentEssaySubmission(telegramId, ctx.from?.first_name || 'Student', transcribed, (m, e) => ctx.reply(m, e));
    }
  } catch (err: any) {
    await ctx.reply(`Could not process image: ${err.message}`);
  }
});

bot.on('message:text', async (ctx) => {
  const text = ctx.message.text;
  if (text.startsWith('/')) return;

  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const user = await getUser(telegramId);
  const session = await getBotSession(telegramId);

  if (user?.role === 'tutor' && session?.step === 'awaiting_homework_material') {
    await setBotSession(telegramId, 'awaiting_verification_mode', {
      homeworkType: 'essay_prompt',
      mimeType: 'text/plain',
      promptText: text,
      title: text.slice(0, 48),
    });

    await ctx.reply('Choose verification mode for this essay prompt:', {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Quiz Only', callback_data: 'mode_quiz' }],
          [{ text: 'Voice Defense', callback_data: 'mode_retell' }],
          [{ text: 'Both (Quiz + Voice Defense)', callback_data: 'mode_both' }],
        ],
      },
    });
    return;
  }

  if (user?.role === 'student') {
    try {
      await handleStudentEssaySubmission(telegramId, ctx.from?.first_name || 'Student', text, (m, e) => ctx.reply(m, e));
    } catch (err: any) {
      await ctx.reply(`Essay analysis failed: ${err.message}`);
    }
  } else {
    await ctx.reply('Use /newhomework to assign a prompt or open the Instructor Dashboard:', {
      reply_markup: {
        inline_keyboard: [[{ text: 'Open Instructor Dashboard', web_app: { url: APP_URL } }]],
      },
    });
  }
});

bot.on('message:voice', async (ctx) => {
  const telegramId = ctx.from?.id;
  if (!telegramId) return;
  const user = await getUser(telegramId);
  if (user?.role !== 'student') return;

  try {
    const file = await ctx.api.getFile(ctx.message.voice.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
    const res = await fetch(fileUrl);
    const buffer = Buffer.from(await res.arrayBuffer());

    await ctx.reply('Listening to your voice defense and checking fluency & lexical ownership...');

    const assignments = await getStudentAssignments(telegramId);
    const assignment = assignments[0];
    const promptText = assignment?.source_text_or_prompt || 'Academic Essay Voice Defense';
    const evalResult = await evaluateVoiceNoteAndDefense(buffer, 'audio/ogg', promptText);

    await createSubmission({
      assignment_id: assignment?.id || 'assign-1',
      student_id: telegramId,
      voice_transcript: evalResult.transcript,
      ai_evaluation: { defense: evalResult },
      readiness_score: Math.round(evalResult.fluency_score || 80),
    });

    await ctx.reply(
      `*Voice Defense Evaluated*\n\nTranscript: "${evalResult.transcript}"\nFeedback: ${evalResult.defense_feedback}\nFluency: *${Math.round(evalResult.fluency_score)}%* | Lexical Ownership: *${Math.round(evalResult.lexical_ownership)}%*`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
        },
      }
    );

    const tutorLinks = await getLinkedTutors(telegramId);
    for (const link of tutorLinks) {
      await safeSendMessage(
        link.tutor_id,
        `Voice Defense from *${user.first_name}*:\nFluency: *${Math.round(evalResult.fluency_score)}%* | Ownership: *${Math.round(evalResult.lexical_ownership)}%*\n\n"${evalResult.transcript}"`,
        { parse_mode: 'Markdown' }
      );
    }
  } catch (err: any) {
    console.error('Voice processing error:', err);
    await ctx.reply(`Could not evaluate voice note: ${err.message}`);
  }
});

// ---------- HTTP & Mini App API Routes ----------

app.post('/api/webhook', (req, res, next) => {
  const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
  if (TELEGRAM_WEBHOOK_SECRET && secretHeader !== TELEGRAM_WEBHOOK_SECRET) {
    return res.status(403).json({ error: 'Unauthorized secret token' });
  }
  return (webhookCallback(bot, 'express') as any)(req, res, next);
});

app.get('/api/setup-webhook', async (_req, res) => {
  try {
    const webhookUrl = `${APP_URL}/api/webhook`;
    await bot.api.setWebhook(webhookUrl, {
      secret_token: TELEGRAM_WEBHOOK_SECRET,
    } as any);
    res.json({ success: true, message: `Webhook successfully registered at ${webhookUrl}` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/auth/verify', async (req, res) => {
  const { initData } = req.body;
  const verification = verifyTelegramInitData(initData, BOT_TOKEN);

  if (!verification.valid || !verification.user) {
    return res.status(401).json({ success: false, error: 'Invalid Telegram initData signature' });
  }

  const tgUser = verification.user;
  let dbUser = await getUser(tgUser.id);

  if (!dbUser) {
    dbUser = await upsertUser({
      telegram_id: tgUser.id,
      username: tgUser.username || '',
      first_name: tgUser.first_name || 'Student',
      role: tgUser.id === 87654321 ? 'tutor' : 'student',
    });
  }

  res.json({ success: true, user: dbUser });
});

app.get('/api/miniapp/data', async (req, res) => {
  const telegramId = Number(req.query.telegram_id);
  if (!telegramId) {
    return res.status(400).json({ error: 'telegram_id is required' });
  }

  const user = await getUser(telegramId);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  if (user.role === 'student') {
    const [assignments, submissions, flashcards, tutors] = await Promise.all([
      getStudentAssignments(telegramId),
      getStudentSubmissions(telegramId),
      getStudentFlashcards(telegramId),
      getLinkedTutors(telegramId),
    ]);

    const latestEvalSub = submissions.find((s) => s.ai_evaluation?.overall_score !== undefined) || submissions[0];
    const evalObj = latestEvalSub?.ai_evaluation || {};
    const overallScore = Math.round(evalObj.overall_score ?? latestEvalSub?.readiness_score ?? 85);

    res.json({
      role: 'student',
      user,
      assignments,
      submissions,
      flashcards,
      tutors,
      stats: {
        overallScore,
        targetScore: 90,
        completedCount: submissions.length,
        flashcardCount: flashcards.length,
        rubric: {
          thesis_argumentation: Math.round(evalObj.thesis_argumentation ?? 86),
          coherence_cohesion: Math.round(evalObj.coherence_cohesion ?? 79),
          lexical_depth: Math.round(evalObj.lexical_depth ?? 89),
          grammar_accuracy: Math.round(evalObj.grammar_accuracy ?? 85),
        },
        feedbackSummary:
          evalObj.feedback_summary ||
          'Strong concession-rebuttal structure. Focus on keeping pronoun references unambiguous.',
      },
    });
  } else {
    const [students, assignments, submissions] = await Promise.all([
      getLinkedStudents(telegramId),
      getTutorAssignments(telegramId),
      getTutorSubmissions(telegramId),
    ]);

    const inviteCode = user.invite_code || `inst_${user.telegram_id}`;
    const inviteLink = `https://t.me/${bot.botInfo?.username || BOT_USERNAME}?start=inv_${inviteCode}`;

    const scoredSubs = submissions.filter((s) => typeof s.readiness_score === 'number' && s.readiness_score > 0);
    const avgScore = scoredSubs.length
      ? Math.round(scoredSubs.reduce((acc, s) => acc + Number(s.readiness_score), 0) / scoredSubs.length)
      : 85;

    res.json({
      role: 'tutor',
      user,
      students,
      assignments,
      submissions,
      inviteLink,
      classStats: {
        avgScore,
        totalSubmissions: submissions.length,
        totalAssignments: assignments.length,
      },
    });
  }
});

app.post('/api/miniapp/flashcards', async (req, res) => {
  const { flashcard_id, action, explicit_level } = req.body;
  if (!flashcard_id) return res.status(400).json({ error: 'flashcard_id required' });

  const mastery = await updateFlashcardMastery(flashcard_id, action, explicit_level);
  if (mastery === null) return res.status(404).json({ error: 'Flashcard not found' });

  res.json({ success: true, mastery_level: mastery });
});

app.post('/api/miniapp/submit-essay', async (req, res) => {
  const { student_id, assignment_id, essay_text } = req.body;
  if (!student_id || !essay_text?.trim()) {
    return res.status(400).json({ error: 'student_id and essay_text are required' });
  }

  try {
    const assignments = await getStudentAssignments(Number(student_id));
    const assignment = assignments.find((a) => a.id === assignment_id) || assignments[0];
    const aiResult = await extractEssayAndVocabulary(essay_text, assignment?.source_text_or_prompt || '');

    const spotChecks = aiResult.spot_checks || [];
    const defenseQuestions = aiResult.defense_questions || [];
    const evaluation = aiResult.evaluation || {};
    const overallScore = Math.round(evaluation.overall_score || 82);

    const submission = await createSubmission({
      assignment_id: assignment?.id || 'assign-1',
      student_id: Number(student_id),
      essay_text,
      extracted_spot_checks: spotChecks,
      quiz_score: overallScore,
      ai_evaluation: { ...evaluation, defense_questions: defenseQuestions },
      readiness_score: overallScore,
    });

    const createdCards = [];
    for (const item of spotChecks) {
      const card = await addFlashcard({
        student_id: Number(student_id),
        assignment_id: assignment?.id || null,
        word_or_structure: item.word_or_structure,
        category: item.category === 'Structure' ? 'Structure' : 'Vocabulary',
        pos_or_grammar_tag: item.pos_or_grammar_tag,
        definition: item.definition,
        context_sentence: item.context_sentence,
        usage_note: item.usage_note || '',
        mastery_level: 0,
      });
      createdCards.push(card);
    }

    res.json({ success: true, submission, createdCards });
  } catch (err: any) {
    console.error('Submit essay API error:', err);
    res.status(502).json({ success: false, error: err.message || 'AI evaluation failed' });
  }
});

app.post('/api/miniapp/defense', async (req, res) => {
  const { submission_id, essay_text, questions, answers } = req.body;
  if (!submission_id || !Array.isArray(answers)) {
    return res.status(400).json({ error: 'submission_id and answers are required' });
  }

  try {
    const defenseEval = await evaluateWritingDefense(essay_text || '', questions || [], answers);
    await updateSubmissionDefense(submission_id, answers, defenseEval);
    res.json({ success: true, defenseEval });
  } catch (err: any) {
    console.error('Defense eval error:', err);
    res.status(502).json({ success: false, error: err.message || 'Could not evaluate defense' });
  }
});

app.post('/api/miniapp/homework', async (req, res) => {
  const { tutor_id, title, homework_type, verification_mode, source_text_or_prompt } = req.body;
  if (!tutor_id || !title) return res.status(400).json({ error: 'Missing required fields' });

  try {
    let generatedQuestions: any[] = [];
    try {
      const aiQuestions = await analyzeAssignmentSource(
        Buffer.from(source_text_or_prompt || title, 'utf-8'),
        'text/plain',
        source_text_or_prompt,
        homework_type
      );
      generatedQuestions = aiQuestions.questions || [];
    } catch (aiErr: any) {
      return res.status(502).json({ success: false, error: aiErr.message });
    }

    const assignment = await createAssignment({
      tutor_id: Number(tutor_id),
      student_id: null,
      title,
      homework_type,
      verification_mode,
      source_text_or_prompt,
      generated_questions: generatedQuestions,
      status: 'active',
    });

    const studentLinks = await getLinkedStudents(Number(tutor_id));
    for (const link of studentLinks) {
      await safeSendMessage(
        link.student_id,
        `*New Assignment: ${title}*\n\n${source_text_or_prompt}\n\nVerification: ${verification_mode}\nOpen Essay Field Notes to complete and submit.`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[{ text: 'Open Essay Field Notes', web_app: { url: APP_URL } }]],
          },
        }
      );
    }

    res.json({ success: true, assignment });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ---------- Vite / Static Serving ----------

if (process.env.NODE_ENV !== 'production') {
  const vitePromise = createViteServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
  });
  app.use(async (req, res, next) => {
    try {
      const vite = await vitePromise;
      vite.middlewares(req, res, next);
    } catch (err) {
      next(err);
    }
  });
} else {
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (_, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
