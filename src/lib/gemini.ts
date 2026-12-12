import { GoogleGenAI, Type } from '@google/genai';

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Set it in Settings > Secrets or .env.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const MODEL = 'gemini-2.5-flash';

export async function analyzeAssignmentSource(
  contentBuffer: Buffer,
  mimeType: string,
  promptHint: string,
  homeworkType: string
) {
  const ai = getAiClient();
  const base64Data = contentBuffer.toString('base64');

  const prompt = `You are an expert academic writing instructor. Analyze the attached material (${homeworkType}) along with this prompt/instruction: "${promptHint}".
Generate:
1. A concise title for the assignment.
2. A clear 2-sentence summary of the assignment goals.
3. 3 to 5 targeted comprehension or reasoning questions to verify student authorship and understanding.
Return valid JSON matching the schema.`;

  const parts: any[] = [];
  if (mimeType && mimeType !== 'text/plain') {
    parts.push({
      inlineData: {
        mimeType,
        data: base64Data,
      },
    });
  } else {
    parts.push({ text: `Source Material:\n${contentBuffer.toString('utf-8')}` });
  }
  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggested_title: { type: Type.STRING },
          summary: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctAnswer: { type: Type.STRING },
              },
              required: ['question', 'options', 'correctAnswer'],
            },
          },
        },
        required: ['suggested_title', 'summary', 'questions'],
      },
    },
  });

  return JSON.parse((response.text || '{}').trim());
}

export async function extractEssayFromImage(imageBuffer: Buffer, mimeType: string) {
  const ai = getAiClient();
  const base64Data = imageBuffer.toString('base64');

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: {
      parts: [
        { inlineData: { mimeType, data: base64Data } },
        { text: 'Transcribe the handwritten or printed student essay from this image accurately, preserving paragraph breaks. Return only the transcribed essay text.' },
      ],
    },
  });

  return (response.text || '').trim();
}

export async function extractEssayAndVocabulary(essayText: string, promptContext = '') {
  const ai = getAiClient();
  const prompt = `You are an academic writing assessor for a school/university writing program. Analyze this student essay${promptContext ? ` written for the prompt: "${promptContext}"` : ''}.
1. Extract the 3 most noteworthy advanced vocabulary items or complex grammatical structures used in the essay (categorize each strictly as "Vocabulary" or "Structure").
2. For each item, provide:
   - pos_or_grammar_tag (e.g. "verb", "noun phrase", "emphasis", "formal conditional")
   - definition (plain-English meaning)
   - context_sentence (the sentence or clean excerpt from their essay)
   - usage_note (short practical writing tip)
3. Generate 3 targeted "Writing Defense" questions asking the student to explain specific rhetorical or lexical choices they made in their essay (to verify genuine authorship and understanding).
4. Evaluate the essay on a 0–100 percentage rubric across:
   - thesis_argumentation (0-100)
   - coherence_cohesion (0-100)
   - lexical_depth (0-100)
   - grammar_accuracy (0-100)
   - overall_score (0-100)
   - feedback_summary (concise 2-sentence actionable review)
   - authorship_confidence (0-100 estimate of natural human vs formulaic AI style)
Return valid JSON matching the schema.`;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts: [{ text: `Student Essay:\n${essayText}\n\n${prompt}` }] },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spot_checks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                word_or_structure: { type: Type.STRING },
                category: { type: Type.STRING, enum: ['Vocabulary', 'Structure'] },
                pos_or_grammar_tag: { type: Type.STRING },
                definition: { type: Type.STRING },
                context_sentence: { type: Type.STRING },
                usage_note: { type: Type.STRING },
              },
              required: ['word_or_structure', 'category', 'pos_or_grammar_tag', 'definition', 'context_sentence', 'usage_note'],
            },
          },
          defense_questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                marked_phrase: { type: Type.STRING },
                question: { type: Type.STRING },
              },
              required: ['marked_phrase', 'question'],
            },
          },
          evaluation: {
            type: Type.OBJECT,
            properties: {
              thesis_argumentation: { type: Type.NUMBER },
              coherence_cohesion: { type: Type.NUMBER },
              lexical_depth: { type: Type.NUMBER },
              grammar_accuracy: { type: Type.NUMBER },
              overall_score: { type: Type.NUMBER },
              authorship_confidence: { type: Type.NUMBER },
              feedback_summary: { type: Type.STRING },
            },
            required: [
              'thesis_argumentation',
              'coherence_cohesion',
              'lexical_depth',
              'grammar_accuracy',
              'overall_score',
              'authorship_confidence',
              'feedback_summary',
            ],
          },
        },
        required: ['spot_checks', 'defense_questions', 'evaluation'],
      },
    },
  });

  return JSON.parse((response.text || '{}').trim());
}

export async function evaluateWritingDefense(
  essayText: string,
  questions: string[],
  answers: string[]
) {
  const ai = getAiClient();
  const qaPairs = questions.map((q, i) => `Q${i + 1}: ${q}\nStudent Answer: ${answers[i] || ''}`).join('\n\n');

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: {
      parts: [
        {
          text: `Evaluate whether the student's written defense demonstrates genuine ownership and understanding of their essay.\n\nEssay:\n${essayText}\n\nDefense Q&A:\n${qaPairs}\n\nReturn JSON matching the schema.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          ownership_score: { type: Type.NUMBER },
          passed: { type: Type.BOOLEAN },
          feedback: { type: Type.STRING },
        },
        required: ['ownership_score', 'passed', 'feedback'],
      },
    },
  });

  return JSON.parse((response.text || '{}').trim());
}

export async function evaluateVoiceNoteAndDefense(
  voiceBuffer: Buffer,
  mimeType: string,
  originalEssayOrPrompt: string
) {
  const ai = getAiClient();
  const base64Data = voiceBuffer.toString('base64');

  const prompt = `Listen to this student's Telegram voice note defending their essay or explaining their key vocabulary and arguments for: "${originalEssayOrPrompt}".
Transcribe the voice note and evaluate spoken clarity, lexical ownership, and argument comprehension on a 0–100 scale.
Return valid JSON matching the schema.`;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/ogg',
            data: base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          transcript: { type: Type.STRING },
          fluency_score: { type: Type.NUMBER },
          lexical_ownership: { type: Type.NUMBER },
          defense_feedback: { type: Type.STRING },
          passed: { type: Type.BOOLEAN },
        },
        required: ['transcript', 'fluency_score', 'lexical_ownership', 'defense_feedback', 'passed'],
      },
    },
  });

  return JSON.parse((response.text || '{}').trim());
}
