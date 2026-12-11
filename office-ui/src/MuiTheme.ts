import { createTheme } from '@mui/material/styles'

const muiTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#e59b3e',
      light: '#f5ba68',
      dark: '#bd7924',
      contrastText: '#151210',
    },
    secondary: {
      main: '#58b882',
      light: '#7fd1a2',
      dark: '#3a8f60',
      contrastText: '#111612',
    },
    info: {
      main: '#6ab5f5',
    },
    warning: {
      main: '#e59b3e',
    },
    error: {
      main: '#e8665d',
    },
    background: {
      default: '#151210',
      paper: '#1d1916',
    },
    text: {
      primary: '#f7f1e5',
      secondary: '#bfb4a4',
    },
    divider: 'rgba(235, 202, 152, 0.16)',
  },
  typography: {
    fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    h1: { fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif", fontWeight: 700 },
    h2: { fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif", fontWeight: 700 },
    h3: { fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif", fontWeight: 700 },
    h4: { fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif", fontWeight: 600 },
    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },
  shape: {
    borderRadius: 10,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          touchAction: 'manipulation',
          transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 110ms cubic-bezier(0.25, 0.46, 0.45, 0.94)',
          '&:active': {
            transform: 'scale(0.97)',
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(21, 18, 15, 0.55)',
          '& fieldset': {
            borderColor: 'rgba(235, 202, 152, 0.22)',
          },
          '&:hover fieldset': {
            borderColor: 'rgba(229, 155, 62, 0.48)',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
    MuiTooltip: {
      defaultProps: {
        enterDelay: 280,
        enterNextDelay: 0, // ui-animation rule: subsequent tooltips in a group open instantly
      },
      styleOverrides: {
        tooltip: {
          backgroundColor: '#151210',
          color: '#f7f1e5',
          border: '1px solid rgba(235, 202, 152, 0.24)',
          fontSize: '12px',
          fontWeight: 500,
          padding: '6px 10px',
          borderRadius: '8px',
        },
      },
    },
  },
})

export default muiTheme
