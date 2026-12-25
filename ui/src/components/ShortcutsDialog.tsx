import { Keyboard } from '@phosphor-icons/react';
import { Modal } from './ui/Modal';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const groups: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: 'Navigation',
    items: [
      { keys: ['g', 'o'], label: 'Go to overview' },
      { keys: ['g', 'q'], label: 'Go to query console' },
      { keys: ['/'], label: 'Focus table search' },
    ],
  },
  {
    title: 'Records',
    items: [
      { keys: ['Enter'], label: 'Open focused row' },
      { keys: ['Esc'], label: 'Close dialog, menu or drawer' },
    ],
  },
  {
    title: 'Query console',
    items: [
      { keys: ['Ctrl', 'Space'], label: 'Trigger SQL autocomplete' },
      { keys: ['Ctrl', '↵'], label: 'Run query (⌘ + ↵ on macOS)' },
    ],
  },
  {
    title: 'Help',
    items: [{ keys: ['?'], label: 'Toggle this shortcut guide' }],
  },
];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Keyboard shortcuts"
      description="Move around the studio without leaving the keyboard."
      footer={
        <button type="button" onClick={onClose} className="btn btn-secondary">
          Close
        </button>
      }
    >
      <div className="space-y-5">
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] text-faint uppercase">
              <Keyboard size={11} />
              {group.title}
            </h3>
            <ul className="space-y-1.5">
              {group.items.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-4"
                >
                  <span className="text-xs text-muted">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((key, index) => (
                      <span key={`${key}-${index}`} className="flex items-center gap-1">
                        {index > 0 ? (
                          <span className="text-[9px] text-faint">+</span>
                        ) : null}
                        <span className="kbd">{key}</span>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
