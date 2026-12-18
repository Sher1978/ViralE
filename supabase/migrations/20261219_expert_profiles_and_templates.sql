-- Migration: Multi-Expert Profiles, Script Templates (FOMO & Viral Library), and Reels Studio project metadata

-- 1. Expert Profiles table
CREATE TABLE IF NOT EXISTS public.expert_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Мой экспертный профиль',
    is_default BOOLEAN NOT NULL DEFAULT false,
    niche TEXT NOT NULL DEFAULT '',
    audience_segments JSONB NOT NULL DEFAULT '[]'::jsonb,
    proof_bank JSONB NOT NULL DEFAULT '[]'::jsonb,
    voice_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    anti_slop_list TEXT[] NOT NULL DEFAULT '{}',
    objections JSONB NOT NULL DEFAULT '[]'::jsonb,
    offer JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    completeness_score INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expert_profiles_user_id ON public.expert_profiles(user_id);

ALTER TABLE public.expert_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own expert profiles" ON public.expert_profiles;
CREATE POLICY "Users manage own expert profiles"
  ON public.expert_profiles FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Script Templates table (FOMO & Viral Structures + Custom User Templates)
CREATE TABLE IF NOT EXISTS public.script_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    is_system BOOLEAN NOT NULL DEFAULT false,
    slug TEXT UNIQUE,
    category TEXT NOT NULL DEFAULT 'fomo',
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    recommended_hunt_stages INTEGER[] NOT NULL DEFAULT '{2,3,4}',
    structure_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    example_hook TEXT NOT NULL DEFAULT '',
    usage_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_script_templates_user_id ON public.script_templates(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_script_templates_system ON public.script_templates(is_system, category) WHERE is_system = true;

ALTER TABLE public.script_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "System script templates are readable" ON public.script_templates;
CREATE POLICY "System script templates are readable"
  ON public.script_templates FOR SELECT
  USING (is_system = true);

DROP POLICY IF EXISTS "Users manage own script templates" ON public.script_templates;
CREATE POLICY "Users manage own script templates"
  ON public.script_templates FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Extend projects table with Reels Studio metadata
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS expert_profile_id UUID REFERENCES public.expert_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hunt_stage SMALLINT,
  ADD COLUMN IF NOT EXISTS angle_cell TEXT,
  ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES public.script_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS duration_sec SMALLINT,
  ADD COLUMN IF NOT EXISTS critic_score NUMERIC(3,1),
  ADD COLUMN IF NOT EXISTS critic_notes JSONB;

-- 4. Seed 10 System Script Templates (5 FOMO + 5 Core Viral Formats)
INSERT INTO public.script_templates (slug, is_system, category, name, description, recommended_hunt_stages, structure_json, example_hook)
VALUES
  (
    'fomo_train_left',
    true,
    'fomo',
    'Поезд уже ушёл',
    'Контраст между теми, кто застрял в старом подходе, и лидерами рынка, которые уже перестроились.',
    '{2,3,4}',
    '{"hook_formula":"Пока большинство в [ниша] спорит про [старый метод], сильные игроки уже забирают результат через [новый подход].","tension":"Показать 2 конкретных признака, почему старый способ перестал работать.","reveal":"Объяснить новый механизм без воды через факт/кейс из Proof Bank.","cta_formula":"Приглашение забрать пошаговый чеклист/разбор по кодовому слову."}'::jsonb,
    'Пока рынок спорит, стоит ли это внедрять, твои конкуренты уже закрывают этим клиентов.'
  ),
  (
    'fomo_cost_of_delay',
    true,
    'fomo',
    'Цена промедления (через 6 месяцев)',
    'Показывает скрытую цену бездействия на горизонте 3–6 месяцев без истерики, через математику и факты.',
    '{2,3}',
    '{"hook_formula":"Если оставить всё как есть ещё на полгода, ты потеряешь не деньги — ты потеряешь [конкретный ресурс/позицию].","tension":"Разложить ежедневную микро-утечку времени/денег/лидов.","reveal":"Показать точку невозврата и один первый шаг исправления.","cta_formula":"Кодовое слово для расчёта / диагностики ситуации."}'::jsonb,
    'Самая дорогая ошибка в этом полугодии — думать, что у тебя ещё есть время подождать.'
  ),
  (
    'fomo_quiet_shift',
    true,
    'fomo',
    'Тихая революция в нише',
    'Описывает скрытый сдвиг правил игры, который замечают только практики (идеально для холодных охватов).',
    '{1,2,3}',
    '{"hook_formula":"За последние месяцы в [ниша] тихо поменялось одно правило — и поэтому старые советы больше не дают охватов/продаж.","tension":"Что именно сломалось в привычной связке.","reveal":"Как теперь устроена механика на реальном примере.","cta_formula":"Предложение забрать обновлённый разбор / гайд."}'::jsonb,
    'Никто об этом громко не пишет, но правила в нашей нише уже поменялись.'
  ),
  (
    'fomo_insider_peek',
    true,
    'fomo',
    'Инсайдерский разбор',
    'Эффект подглядывания за тем, что реально делают топ-игроки или клиенты с лучшими результатами.',
    '{3,4}',
    '{"hook_formula":"Я посмотрел десятки разборов в [ниша] и увидел одну вещь, которую делают только те, кто стабильно растёт.","tension":"Контраст: что показывают публично vs что делают внутри.","reveal":"Конкретный приём + цифра из Proof Bank.","cta_formula":"Кодовое слово на шаблон/инструмент."}'::jsonb,
    'Вот что на самом деле происходит за закрытыми дверями у проектов, которые растут вдвое.'
  ),
  (
    'fomo_window_now',
    true,
    'fomo',
    'Окно возможностей',
    'Объясняет, почему именно сейчас порог входа ниже или отдача выше, с честной привязкой к офферу.',
    '{4,5}',
    '{"hook_formula":"Сейчас в [ниша] открыто редкое окно на 2–3 месяца — дальше порог входа вырастет в разы.","tension":"Почему это окно временно (алгоритмы, сезон, конкуренция).","reveal":"Что нужно сделать прямо сейчас: 1-2-3.","cta_formula":"Прямой вход в продукт/консультацию по кодовому слову."}'::jsonb,
    'Сейчас можно занять позицию в три раза дешевле, чем через пару месяцев — вот почему.'
  ),
  (
    'case_before_shift_after',
    true,
    'case',
    'Кейс: До → Сдвиг → После',
    'Разбор реального кейса из Proof Bank с фокусом на одном неочевидном изменении, которое дало результат.',
    '{4,5}',
    '{"hook_formula":"Сначала [исходная точка], потом мы поменяли одну деталь — и получили [результат из Proof Bank].","tension":"Что пробовали до этого и почему не сработало.","reveal":"Какое одно решение перевернуло цифры.","cta_formula":"Разбор ситуации клиента или получение плана внедрения."}'::jsonb,
    'Мы убрали половину действий, и заявок стало больше — вот что именно сработало.'
  ),
  (
    'objection_crusher',
    true,
    'objection',
    'Снятие возражения в лоб',
    'Честно берёт главное возражение ЦА («дорого», «нет времени», «у меня другая ниша») и разбирает его логику.',
    '{3,4,5}',
    '{"hook_formula":"«[Дословная цитата возражения клиента]» — так мне отвечают чаще всего, и вот где здесь ловушка.","tension":"Признать правоту страха и объяснить, откуда он берётся.","reveal":"Показать, как возражение решается на практике через подход эксперта.","cta_formula":"Безопасный первый шаг без риска."}'::jsonb,
    '«У меня нет на это времени» — вот почему именно из-за этого времени и не появляется.'
  ),
  (
    'myth_unpopular_take',
    true,
    'provocation',
    'Непопулярное мнение',
    'Лобовое столкновение с популярным банальным советом в нише.',
    '{1,2}',
    '{"hook_formula":"Совет «[попсовый совет в нише]» вредит больше всего — вот что происходит на практике.","tension":"Почему этот совет звучит красиво, но ломает результат.","reveal":"Альтернативный рабочий принцип.","cta_formula":"Обсуждение в комментариях или гайд с рабочими схемами."}'::jsonb,
    'Самый популярный совет в моей нише — гарантированный способ слить бюджет.'
  ),
  (
    'mistake_one_minute',
    true,
    'myth',
    'Микро-ошибка на миллион',
    'Фокус на одной маленькой детали в процессе, которая тихо портит весь результат.',
    '{2,3}',
    '{"hook_formula":"Одна мелкая деталь в [процесс], из-за которой 8 из 10 попыток даже не доходят до результата.","tension":"Где именно возникает сбой и почему его не видно сразу.","reveal":"Как проверить это у себя за 30 секунд.","cta_formula":"Кодовое слово на чеклист самопроверки."}'::jsonb,
    'Люди чинят всё подряд, хотя проблема сидит в одной первой строчке.'
  ),
  (
    'story_anti_case',
    true,
    'story',
    'Личный провал → Принцип',
    'Искренняя история ошибки из Proof Bank, которая рождает доверие без напускного «успешного успеха».',
    '{1,2,3,4}',
    '{"hook_formula":"Самый дорогой провал, который научил меня [главный принцип] больше, чем любые курсы.","tension":"Как именно всё пошло не так в реальной ситуации.","reveal":"Какой вывод и правило я вынес и теперь применяю с клиентами.","cta_formula":"Мягкое приглашение забрать рабочую методику."}'::jsonb,
    'Я потерял на этом три недели работы, прежде чем понял одну простую вещь.'
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  recommended_hunt_stages = EXCLUDED.recommended_hunt_stages,
  structure_json = EXCLUDED.structure_json,
  example_hook = EXCLUDED.example_hook,
  updated_at = now();
