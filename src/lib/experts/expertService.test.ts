import { describe, it, expect } from 'vitest';
import {
  calculateCompletenessScore,
  mergeParsedExpertData,
  normalizeExpertProfile,
} from './expertService';

describe('Expert Portrait Service', () => {
  it('computes completeness score accurately', () => {
    const empty = normalizeExpertProfile({ name: 'Test' }, 'u1');
    expect(empty.completeness_score).toBe(0);

    const rich = normalizeExpertProfile(
      {
        name: 'Dr. Alex',
        niche: 'Стоматология без боли',
        audience_segments: [
          {
            id: 'a1',
            label: 'Боящиеся лечения взрослые',
            pains: 'Страх боли и скрытых доплат',
            desires: 'Понятный план и цена заранее',
            clientQuotes: ['Боюсь, что насчитают в три раза больше'],
          },
        ],
        proof_bank: [
          { id: 'p1', type: 'case', title: 'Кейс 1', metricOrDetail: '320 пациентов', context: 'за год' },
          { id: 'p2', type: 'fact', title: 'Факт 2', metricOrDetail: '18 мин', context: 'средний приём' },
          { id: 'p3', type: 'failure', title: 'Провал', metricOrDetail: '-12%', context: 'старая запись' },
        ],
        voice_profile: {
          tone: 'Спокойный практик',
          speakingStyle: 'Короткие фразы',
          signaturePhrases: [],
          sampleTranscripts: ['Смотри, почему люди боятся стоматолога...'],
        },
        offer: {
          leadMagnet: 'План лечения за 15 минут',
          keywordCta: 'ПЛАН',
          mainProduct: 'Диагностика 3D',
          fomoTrigger: 'До конца месяца 3D-снимок включён',
          mainEnemy: 'Непрозрачные прайсы',
        },
      },
      'u1'
    );
    expect(rich.completeness_score).toBe(100);
  });

  it('merges parsed document data without losing existing proof bank items', () => {
    const base = normalizeExpertProfile(
      {
        name: 'Основной экспертный профиль',
        niche: 'Маркетинг',
        proof_bank: [
          { id: 'p1', type: 'case', title: 'Кейс А', metricOrDetail: '+40 лидов', context: 'кофейня' },
        ],
      },
      'u1'
    );

    const merged = mergeParsedExpertData(base, {
      name: 'Игорь',
      proof_bank: [
        { id: 'p1', type: 'case', title: 'Кейс А', metricOrDetail: '+40 лидов', context: 'кофейня' },
        { id: 'p2', type: 'case', title: 'Кейс Б', metricOrDetail: 'x2.4 ROMI', context: 'салон' },
      ],
    }, 'merge');

    expect(merged.name).toBe('Игорь');
    expect(merged.proof_bank?.length).toBe(2);
  });
});
