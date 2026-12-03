/** 레퍼런스 감상 목록. 음원 링크는 바뀌기 쉬워서 제목·연주자로 YouTube 검색을 연다 */
export function listenUrl(title: string, by: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} ${by}`)}`;
}

export function ListenList({ items }: { items: readonly { title: string; by: string; why?: string }[] }) {
  return (
    <ul className="refs">
      {items.map((r) => (
        <li key={`${r.title}-${r.by}`}>
          <a href={listenUrl(r.title, r.by)} target="_blank" rel="noreferrer">
            <strong>{r.title}</strong> — {r.by} ↗
          </a>
          {r.why && <p className="muted small">{r.why}</p>}
        </li>
      ))}
    </ul>
  );
}
