import { useState } from 'react';
import { buildExclude, excludeGloss } from '../../../shared/prompts';
import { lessonsFor } from '../../../shared/styles';
import { CopyBox, Section } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { listenUrl } from '../../components/Listen';
import { ModeBadge } from '../../components/SunoGuide';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import type { TabProps } from './InstrumentPage';

export function ExploreTab({ ins, data, refresh, prompt }: TabProps) {
  const { catalog } = useStore();
  const [evaluating, setEvaluating] = useState<{ style: string; exclude: string; file?: string } | null>(null);
  const defaultExclude = buildExclude(ins, catalog.instruments, prompt.excludeConfusable);
  const files = data.files.filter((f) => f.slot === 'explore');
  const lessons = lessonsFor(ins.id, catalog.lessons);
  return (
    <div className="stack">
      {lessons.length > 0 && (
        <Section title="이 악기가 나오는 양식 레슨" sub="음악사의 거장과 전통이 이 악기를 어떻게 썼는지, 레퍼런스와 근거 문서를 곁들여 배운다.">
          <div className="ins-chips">
            {lessons.map((l) => (
              <a key={l.id} className="ins-chip" href={href('style', l.id)}>
                {l.title} <span className="muted small">{l.who}</span>
              </a>
            ))}
          </div>
        </Section>
      )}

      <Section title="심화 탐구" sub="표준 테스트(T1–T5)를 마친 뒤, 이 악기의 표현력을 끝까지 끌어내는 프롬프트. 시그니처 주법·관용구·극단 음역을 다룬다.">
        <div className="explore-grid">
          {ins.suno.explore.map((e) => {
            const exclude = e.exclude ?? defaultExclude;
            return (
              <article key={e.title} className="explore-card">
                <h4>
                  {e.title} <ModeBadge mode="custom" />
                </h4>
                <p className="muted small">{e.goal}</p>
                {e.ref && (
                  <p className="small">
                    레퍼런스:{' '}
                    <a href={listenUrl(e.ref.title, e.ref.by)} target="_blank" rel="noreferrer">
                      {e.ref.title} — {e.ref.by} ↗
                    </a>
                  </p>
                )}
                <CopyBox label="Styles" text={e.style} limit={1000} rows={5} ko={e.ko} />
                <CopyBox label="Exclude" text={exclude} rows={2} ko={excludeGloss(exclude, catalog.instruments)} />
                <button className="btn small" onClick={() => setEvaluating({ style: e.style, exclude })}>
                  ＋ 결과 저장
                </button>
              </article>
            );
          })}
        </div>
      </Section>

      {evaluating && (
        <Section title="심화 탐구 결과 저장">
          <GenerationForm
            ins={ins}
            test="explore"
            style={evaluating.style}
            exclude={evaluating.exclude}
            files={files}
            initialFile={evaluating.file}
            onSaved={() => {
              setEvaluating(null);
              refresh();
            }}
            onCancel={() => setEvaluating(null)}
          />
        </Section>
      )}

      <Section title="심화 탐구 결과물">
        <UploadZone ins={ins} slot="explore" source="suno" onDone={refresh} />
        <FileList ins={ins} files={files} onChange={refresh} onEvaluate={(f) => setEvaluating({ style: '', exclude: '', file: f.rel })} />
      </Section>

      <Section title="기록">
        <GenerationLog ins={ins} generations={data.lab.generations.filter((g) => g.test === 'explore')} files={data.files} onChange={refresh} />
      </Section>
    </div>
  );
}
