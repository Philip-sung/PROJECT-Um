import { useState } from 'react';
import { buildExclude } from '../../../shared/prompts';
import { CopyBox, Section } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { useStore } from '../../lib/store';
import type { TabProps } from './InstrumentPage';

export function ExploreTab({ ins, data, refresh, prompt }: TabProps) {
  const { catalog } = useStore();
  const [evaluating, setEvaluating] = useState<{ style: string; exclude: string; file?: string } | null>(null);
  const defaultExclude = buildExclude(ins, catalog.instruments, prompt.excludeConfusable);
  const files = data.files.filter((f) => f.slot === 'explore');
  return (
    <div className="stack">
      <Section title="심화 탐구" sub="표준 테스트(T1–T5)를 마친 뒤, 이 악기의 표현력을 끝까지 끌어내는 프롬프트. 시그니처 주법·관용구·극단 음역을 다룬다.">
        <div className="explore-grid">
          {ins.suno.explore.map((e) => {
            const exclude = e.exclude ?? defaultExclude;
            return (
              <article key={e.title} className="explore-card">
                <h4>{e.title}</h4>
                <p className="muted small">{e.goal}</p>
                <CopyBox label="Style" text={e.style} limit={1000} rows={5} />
                <CopyBox label="Exclude" text={exclude} rows={2} />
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
