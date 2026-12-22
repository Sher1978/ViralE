/**
 * videoScoreLibrary.ts
 * Curated Few-Shot Video Score Library (RAG) for Virali AI.
 * Maps semantic speech intents (Growth, Myth, List, Hook, Statistic) 
 * to high-converting motion graphics and camera cut patterns.
 */

export interface VideoScorePattern {
  id: string;
  intentCategory: 'growth_metric' | 'contrarian_myth' | 'list_step' | 'high_impact_hook' | 'statistic_callout';
  keywords: string[];
  suggestedElementType: 'chart' | 'kinetic_quote' | 'tweet_card' | 'list' | 'stat_callout' | '3d_icon';
  suggestedCameraCut: 'punch_zoom' | 'scale_to_circle' | 'move_left' | 'micro_zoom';
  soundEffect: 'whoosh' | 'pop' | 'click';
  fewShotExample: {
    phrasePattern: string;
    propsTemplate: Record<string, any>;
  };
}

export const FEW_SHOT_VIDEO_SCORES: VideoScorePattern[] = [
  {
    id: 'score_growth_1',
    intentCategory: 'growth_metric',
    keywords: ['выросли', 'рост на', 'увеличили на', 'конверсия', 'процентов', '%', 'в 3 раза', 'выросла на'],
    suggestedElementType: 'chart',
    suggestedCameraCut: 'micro_zoom',
    soundEffect: 'whoosh',
    fewShotExample: {
      phrasePattern: 'Используй chart ТОЛЬКО если спикер назвал минимум 2 реальных числа/процента',
      propsTemplate: {
        title: 'Динамика роста',
        values: [35, 85]
      }
    }
  },
  {
    id: 'score_stat_1',
    intentCategory: 'statistic_callout',
    keywords: ['статистика', 'исследования', '%', 'x', 'миллион', 'тысяч'],
    suggestedElementType: 'stat_callout',
    suggestedCameraCut: 'punch_zoom',
    soundEffect: 'pop',
    fewShotExample: {
      phrasePattern: 'Используй stat_callout ТОЛЬКО для реального числа из речи спикера',
      propsTemplate: {
        statValue: 'ТОЧНОЕ ЧИСЛО ИЗ РЕЧИ',
        statLabel: 'Контекст из фразы'
      }
    }
  },
  {
    id: 'score_contrarian_1',
    intentCategory: 'contrarian_myth',
    keywords: ['миф', 'главная ошибка', 'правда в том', 'на самом деле', 'ложь', 'не делайте', 'секрет', 'фишка'],
    suggestedElementType: 'kinetic_quote',
    suggestedCameraCut: 'punch_zoom',
    soundEffect: 'whoosh',
    fewShotExample: {
      phrasePattern: 'Первая главная ошибка большинства предпринимателей',
      propsTemplate: {
        quoteText: 'Главная ошибка — отсутствие системы',
        highlightKeywords: ['ошибка']
      }
    }
  },
  {
    id: 'score_list_1',
    intentCategory: 'list_step',
    keywords: ['шага', 'шагов', 'ошибки', 'причины', 'правила', 'во-первых', 'во-вторых', 'в-третьих'],
    suggestedElementType: 'list',
    suggestedCameraCut: 'micro_zoom',
    soundEffect: 'click',
    fewShotExample: {
      phrasePattern: 'Вот 3 главных фактора удержания клиентов',
      propsTemplate: {
        title: 'Главные шаги',
        items: ['Пункт из речи 1', 'Пункт из речи 2', 'Пункт из речи 3']
      }
    }
  },
  {
    id: 'score_hook_1',
    intentCategory: 'high_impact_hook',
    keywords: ['как сделать', 'почему ваш', 'стоп', 'внимание', 'разбор'],
    suggestedElementType: 'kinetic_quote',
    suggestedCameraCut: 'punch_zoom',
    soundEffect: 'whoosh',
    fewShotExample: {
      phrasePattern: 'Короткий ударный хук из первых слов спикера',
      propsTemplate: {
        quoteText: 'Ударная фраза-хук',
        highlightKeywords: ['ключевое']
      }
    }
  }
];

/**
 * RAG Semantic Matcher: Finds relevant Few-Shot Video Scores for a transcript segment.
 * Returns empty array when no keywords match (never forces irrelevant growth charts).
 */
export function findMatchingVideoScores(text: string): VideoScorePattern[] {
  if (!text) return [];

  const lower = text.toLowerCase();
  return FEW_SHOT_VIDEO_SCORES.filter(score => {
    return score.keywords.some(kw => lower.includes(kw.toLowerCase()));
  });
}

/**
 * Returns RAG context string to inject into Director & Art Director prompts
 */
export function buildFewShotRagPromptContext(transcriptText: string): string {
  const matches = findMatchingVideoScores(transcriptText);
  if (matches.length === 0) return '';

  return `
--- FEW-SHOT VIDEO SCORE LIBRARY (RAG MATCHES) ---
На основе семантического анализа текста подтянуты следующие образцовые монтажные решения:
${matches.map(m => `
- Категория: ${m.intentCategory}
  Фраза-триггер: "${m.fewShotExample.phrasePattern}"
  Рекомендуемый тип графики: ${m.suggestedElementType}
  Камера: ${m.suggestedCameraCut} (Звук: ${m.soundEffect})
  Шаблон данных: ${JSON.stringify(m.fewShotExample.propsTemplate)}
`).join('\n')}
---------------------------------------------------
  `;
}
