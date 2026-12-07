import { useEffect, useState } from 'react';
import { marked } from 'marked';
import { MIDI_KINDS } from '../../../shared/midi-kinds';
import { CopyBox, Empty, Section } from '../../components/ui';
import { FileList, GenerationLog, UploadZone } from '../../components/lab';
import { api, midiUrl } from '../../lib/api';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';

function Conquer({ id, label, hint, done, ins, refresh }: { id: 'mine' | 'study'; label: string; hint: string; done: boolean } & Pick<TabProps, 'ins' | 'refresh'>) {
  return (
    <label className={cx('conquer', done && 'on')}>
      <input
        type="checkbox"
        checked={done}
        onChange={async (e) => {
          await api.setChecklist(ins.id, id, e.target.checked);
          refresh();
        }}
      />
      <span>
        <strong>{label}</strong>
        <span className="muted small"> {hint}</span>
      </span>
    </label>
  );
}

export function MineTab({ ins, data, refresh, prompt }: TabProps) {
  const mine = data.files.filter((f) => f.source === 'mine');
  return (
    <div className="stack">
      <Section title="직접 연주하기" sub="귀로 들은 것을 손으로 재현하면 그 악기의 음역·주법이 몸에 남는다.">
        <ol className="steps">
          <li>아래 MIDI를 받아 Logic 트랙에 놓고, 이 악기의 Logic 패치로 한 번 들어 본다.</li>
          <li>같은 음형을 MIDI controller로 직접 연주해 녹음한다. velocity와 Mod Wheel(CC1)로 셈여림을 표현해 본다.</li>
          <li>Suno 결과와 같은 음형이면 해당 단계(음색~역할)의 "내 녹음"에, 자유 연주면 여기에 bounce를 올린다.</li>
        </ol>
        <div className="midi-grid">
          {MIDI_KINDS.map((m) => (
            <a key={m.id} className="midi-card" href={midiUrl(ins.id, m.id, prompt.bpm)} download>
              <strong>{m.ko}</strong>
              <span className="muted small">{m.desc}</span>
            </a>
          ))}
        </div>
      </Section>
      <Section title="자유 녹음">
        <UploadZone ins={ins} slot="mine" source="mine" onDone={refresh} />
      </Section>
      <Section title={`내 녹음 전체 (${mine.length})`} sub="모든 테스트의 내 녹음을 모아 본다.">
        <FileList ins={ins} files={mine} onChange={refresh} showSlot empty="아직 직접 녹음한 파일이 없습니다." />
      </Section>
      <Conquer id="mine" label="직접 연주 완료" hint="이 악기의 음역과 대표 주법을 controller로 흉내 내 녹음했으면 체크한다." done={data.lab.checklist.mine === true} ins={ins} refresh={refresh} />
    </div>
  );
}

export function StudyTab({ ins, data, refresh }: TabProps) {
  const [text, setText] = useState(data.notes);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [saved, setSaved] = useState(true);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    setText(data.notes);
    setSaved(true);
  }, [data.notes]);
  const study = data.files.filter((f) => f.slot === 'study');

  const save = async () => {
    await api.saveNotes(ins.id, text);
    setSaved(true);
  };

  return (
    <div className="stack">
      <Section
        title="스터디 노트"
        sub={`library/${ins.family}/${ins.id}/notes.md`}
        actions={
          <>
            <button className="btn small ghost" onClick={() => setMode(mode === 'edit' ? 'preview' : 'edit')}>
              {mode === 'edit' ? '미리보기' : '편집'}
            </button>
            <button className={cx('btn small', saved ? 'ghost' : 'primary')} onClick={() => void save()}>
              {saved ? '저장됨' : '저장 (⌘S)'}
            </button>
          </>
        }
      >
        {mode === 'edit' ? (
          <textarea
            className="notes-editor"
            rows={18}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSaved(false);
            }}
            onBlur={() => !saved && void save()}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                e.preventDefault();
                void save();
              }
            }}
          />
        ) : (
          <div className="markdown" dangerouslySetInnerHTML={{ __html: marked.parse(text, { async: false }) }} />
        )}
        <CopyBox
          label="노트 템플릿"
          rows={6}
          text={`## 한 줄 정의\n\n## 소리만 듣고 알아채는 법\n\n## 음역별 느낌 (저 / 중 / 고)\n\n## 자주 쓰는 주법과 쓰임새\n\n## Logic에서 고를 패치\n\n## 헷갈렸던 것`}
        />
      </Section>

      <Section title="스터디 자료" sub="악보·PDF·이미지·운지표 등">
        <UploadZone ins={ins} slot="study" source="suno" onDone={refresh} />
        <FileList ins={ins} files={study} onChange={refresh} empty="자료가 없습니다." />
      </Section>

      <Section title="링크" sub="강좌 영상, 연주 영상, 아티클">
        {data.lab.links.length === 0 && <Empty>저장한 링크가 없습니다.</Empty>}
        <ul className="links">
          {data.lab.links.map((l) => (
            <li key={l.id}>
              <a href={l.url} target="_blank" rel="noreferrer">
                {l.title} ↗
              </a>
              <button
                className="btn small ghost danger"
                onClick={async () => {
                  await api.deleteLink(ins.id, l.id);
                  refresh();
                }}
              >
                삭제
              </button>
            </li>
          ))}
        </ul>
        <form
          className="row gap"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!url) return;
            await api.addLink(ins.id, title, url);
            setTitle('');
            setUrl('');
            refresh();
          }}
        >
          <input placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn small">추가</button>
        </form>
      </Section>

      <LegacyResults ins={ins} data={data} refresh={refresh} />

      <Conquer id="study" label="노트 정리 완료" hint="노트 템플릿의 항목을 자기 말로 채웠으면 체크한다." done={data.lab.checklist.study === true} ins={ins} refresh={refresh} />
    </div>
  );
}

/**
 * 단계가 다섯으로 합쳐지기 전의 Sounds · 심화 탐구 · 양식 레슨 화면에서 저장한 결과.
 * 그 화면들은 없어졌지만 파일과 점수는 그대로 남아 있어서 여기서 다시 듣는다.
 */
function LegacyResults({ ins, data, refresh }: Pick<TabProps, 'ins' | 'data' | 'refresh'>) {
  const legacy = (slot: string) => slot === 'sounds' || slot === 'explore';
  const files = data.files.filter((f) => legacy(f.slot));
  const gens = data.lab.generations.filter((g) => legacy(g.test));
  if (files.length === 0 && gens.length === 0) return null;
  return (
    <Section title="이전 구성에서 저장한 결과" sub="Sounds · 심화 탐구 · 양식 레슨 화면에서 남긴 파일과 점수. 새 결과는 음색~역할 단계에 쌓인다.">
      <details>
        <summary className="small">
          파일 {files.length}개 · 기록 {gens.length}개
        </summary>
        <FileList ins={ins} files={files} onChange={refresh} showSlot />
        <GenerationLog ins={ins} generations={gens} files={data.files} onChange={refresh} />
      </details>
    </Section>
  );
}
