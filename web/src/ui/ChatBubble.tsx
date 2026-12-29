import type { Lang } from '../../../shared/domain';

/** *Tebal* dan _miring_ seperti di WhatsApp; sisanya apa adanya. */
const styled = (line: string) =>
  line.split(/(\*[^*]+\*|^_[^_]+_$)/).map((part, i) => {
    if (/^\*[^*]+\*$/.test(part)) return <b key={i}>{part.slice(1, -1)}</b>;
    if (/^_[^_]+_$/.test(part)) return <i key={i}>{part.slice(1, -1)}</i>;
    return part;
  });

/** Pesan seperti yang akan diterima pelanggan: gambar QR di atas, teks nota di bawahnya. */
export function ChatBubble({ text, lang, qr, caption, label }: { text: string; lang: Lang; qr: string; caption: string; label: string }) {
  return (
    <div className="chat" role="group" aria-label={label} lang={lang}>
      {qr && (
        <div className="chat-qr">
          <div role="img" aria-label={caption} dangerouslySetInnerHTML={{ __html: qr }} />
          <b aria-hidden>{caption}</b>
        </div>
      )}
      <div className="chat-text">
        {text.split('\n').map((line, i) => (
          <p key={i}>{line ? styled(line) : ' '}</p>
        ))}
      </div>
    </div>
  );
}
