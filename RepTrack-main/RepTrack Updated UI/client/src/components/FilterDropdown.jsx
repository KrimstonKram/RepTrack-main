import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

function FilterDropdown({ label, selectedLabel, options, onSelect }) {
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const handleOutsideClick = (event) => {
      if (!dropdownRef.current?.contains(event.target)) setOpen(false)
    }
    const handleEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div className="filter-dropdown" ref={dropdownRef}>
      <button
        type="button"
        className={`filter-dropdown-trigger ${selectedLabel ? 'has-selection' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selectedLabel || label}</span>
        <ChevronDown size={15} className={open ? 'rotated' : ''} />
      </button>
      {open && (
        <div className="filter-dropdown-menu" role="menu">
          {options.map((option) => (
            <button
              type="button"
              role="menuitem"
              key={typeof option === 'string' ? option : option.label}
              className={
                (typeof option === 'string' ? option : option.value) === selectedLabel
                  ? 'selected'
                  : ''
              }
              onClick={() => {
                onSelect(typeof option === 'string' ? option : option.value)
                setOpen(false)
              }}
            >
              {typeof option === 'string' ? option : (
                <span className="filter-dropdown-group">
                  <span>{option.label}</span>
                  {option.values.map((value) => (
                    <span
                      key={value}
                      className={`filter-dropdown-option ${value === selectedLabel ? 'selected' : ''}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        onSelect(value)
                        setOpen(false)
                      }}
                    >
                      {value}
                    </span>
                  ))}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default FilterDropdown