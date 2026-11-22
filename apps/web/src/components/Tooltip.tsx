import { useState } from 'react';

interface TooltipProps {
  text: string;
}

export function Tooltip({ text }: TooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-block ml-1">
      <button
        type="button"
        aria-label="Mais informações"
        className="w-4 h-4 rounded-full bg-gray-300 text-xs text-gray-700 leading-4 text-center"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-10 left-5 top-0 w-56 rounded bg-gray-800 p-2 text-xs text-white shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}
