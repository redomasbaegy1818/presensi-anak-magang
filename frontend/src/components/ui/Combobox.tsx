import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import { FieldShell } from './FieldShell.tsx';
import { IconChevronDown } from './Icons.tsx';
import {
  CONTROL_BASE_CLASSES,
  getControlBorderClass,
} from './fieldStyles.ts';

export interface ComboboxProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'size' | 'value' | 'onChange' | 'list'
  > {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly string[];
  hint?: string;
  error?: string;
}

export const Combobox = forwardRef<HTMLInputElement, ComboboxProps>(
  function Combobox(
    {
      id,
      label,
      value,
      onValueChange,
      options,
      hint,
      error,
      required,
      disabled,
      className,
      placeholder,
      onFocus,
      onKeyDown,
      ...rest
    },
    forwardedRef,
  ) {
    const innerInputRef = useRef<HTMLInputElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const listboxId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const [filterByInput, setFilterByInput] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    useImperativeHandle(forwardedRef, () => innerInputRef.current!);

    const filteredOptions = useMemo(() => {
      const query = value.trim().toLowerCase();
      if (!filterByInput || !query) {
        return options;
      }
      return options.filter((opt) => opt.toLowerCase().includes(query));
    }, [filterByInput, options, value]);

    useEffect(() => {
      if (!isOpen) return;

      const handlePointerDown = (event: PointerEvent) => {
        if (!containerRef.current?.contains(event.target as Node)) {
          setIsOpen(false);
          setActiveIndex(-1);
        }
      };

      document.addEventListener('pointerdown', handlePointerDown);
      return () => {
        document.removeEventListener('pointerdown', handlePointerDown);
      };
    }, [isOpen]);

    const selectOption = (optionValue: string) => {
      onValueChange(optionValue);
      setIsOpen(false);
      setFilterByInput(false);
      setActiveIndex(-1);
    };

    const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
      if (disabled) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          setFilterByInput(false);
          setActiveIndex(options.length > 0 ? 0 : -1);
        } else if (filteredOptions.length > 0) {
          setActiveIndex((prev) =>
            prev < filteredOptions.length - 1 ? prev + 1 : 0,
          );
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          setFilterByInput(false);
          setActiveIndex(options.length > 0 ? options.length - 1 : -1);
        } else if (filteredOptions.length > 0) {
          setActiveIndex((prev) =>
            prev > 0 ? prev - 1 : filteredOptions.length - 1,
          );
        }
      } else if (
        event.key === 'Enter' &&
        isOpen &&
        activeIndex >= 0 &&
        activeIndex < filteredOptions.length
      ) {
        event.preventDefault();
        selectOption(filteredOptions[activeIndex]);
      } else if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setActiveIndex(-1);
      } else if (event.key === 'Tab') {
        setIsOpen(false);
        setActiveIndex(-1);
      }

      onKeyDown?.(event);
    };

    const trimmedValue = value.trim();

    return (
      <FieldShell
        id={id}
        label={label}
        required={required}
        hint={hint}
        error={error}
      >
        {({ id: fieldId, describedBy, isInvalid }) => (
          <div
            ref={containerRef}
            className="relative"
            onBlur={(event) => {
              if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
                setIsOpen(false);
                setActiveIndex(-1);
              }
            }}
          >
            <input
              ref={innerInputRef}
              id={fieldId}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={
                isOpen && activeIndex >= 0
                  ? `${listboxId}-option-${activeIndex}`
                  : undefined
              }
              required={required}
              disabled={disabled}
              placeholder={placeholder}
              value={value}
              aria-invalid={isInvalid || undefined}
              aria-describedby={describedBy}
              onFocus={(event) => {
                if (!disabled) {
                  setFilterByInput(false);
                  setIsOpen(true);
                }
                onFocus?.(event);
              }}
              onClick={() => {
                if (!disabled) {
                  setFilterByInput(false);
                  setIsOpen(true);
                }
              }}
              onChange={(event) => {
                onValueChange(event.target.value);
                setFilterByInput(true);
                setActiveIndex(-1);
                if (!isOpen) {
                  setIsOpen(true);
                }
              }}
              onKeyDown={handleInputKeyDown}
              className={[
                CONTROL_BASE_CLASSES,
                getControlBorderClass(isInvalid),
                'pr-10',
                className,
              ]
                .filter(Boolean)
                .join(' ')}
              {...rest}
            />

            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label={isOpen ? 'Tutup pilihan' : 'Tampilkan pilihan'}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (disabled) return;
                setFilterByInput(false);
                setActiveIndex(-1);
                setIsOpen((prev) => !prev);
                innerInputRef.current?.focus();
              }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 flex size-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-50"
            >
              <IconChevronDown
                className={[
                  'size-4 transition-transform',
                  isOpen ? 'rotate-180' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            </button>

            {isOpen && !disabled && (
              <ul
                id={listboxId}
                role="listbox"
                aria-label={label}
                className="absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border-input)] bg-white py-1 shadow-lg"
              >
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((option, index) => {
                    const isSelected = option === value;
                    const isActive = index === activeIndex;
                    return (
                      <li
                        key={option}
                        id={`${listboxId}-option-${index}`}
                        role="option"
                        aria-selected={isSelected}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => selectOption(option)}
                        className={[
                          'cursor-pointer px-3 py-2 text-sm text-[var(--color-text-primary)] transition-colors',
                          isActive || isSelected
                            ? 'bg-[var(--color-bg-subtle)]'
                            : 'hover:bg-[var(--color-bg-subtle)]',
                          isSelected ? 'font-medium' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {option}
                      </li>
                    );
                  })
                ) : (
                  <li
                    role="option"
                    aria-selected={false}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setIsOpen(false)}
                    className="cursor-pointer px-3 py-2 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]"
                  >
                    {trimmedValue
                      ? `Gunakan "${trimmedValue}"`
                      : 'Ketikkan nama divisi penempatan...'}
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </FieldShell>
    );
  },
);
