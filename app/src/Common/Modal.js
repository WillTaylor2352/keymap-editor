import ReactDOM from "react-dom"

const styles = {
  wrapper: {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '100vw',
    height: '100vh',
    backgroundColor: 'var(--overlay-bg)',
    zIndex: '50',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    display: 'block'
  }
}

export default function Modal({ children, onBackdropClick }) {
  // Only clicks on the backdrop itself count, not ones inside the content.
  const handleClick = event => {
    if (onBackdropClick && event.target === event.currentTarget) {
      onBackdropClick()
    }
  }

  return ReactDOM.createPortal(
    <div style={styles.wrapper} onClick={handleClick}>
      <div style={styles.content}>
        {children}
      </div>
    </div>,
    document.getElementById('modal-root')
  )
}
