import { createTheme } from '@mui/material/styles'

const muiTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#f5b864',
      light: '#ffd599',
      dark: '#c98834',
      contrastText: '#141724',
    },
    secondary: {
      main: '#42eacb',
      light: '#7ef3dc',
      dark: '#1cb89d',
      contrastText: '#0f1320',
    },
    warning: {
      main: '#f5b864',
    },
    background: {
      default: '#171a29',
      paper: '#202438',
    },
    text: {
      primary: '#f4f5fb',
      secondary: '#b8c0dc',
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
        },
      },
    },
    MuiFab: {
      styleOverrides: {
        root: {
          backgroundColor: '#23283d',
          color: '#f4f5fb',
          border: '1px solid rgba(245, 184, 100, 0.28)',
          '&:hover': {
            backgroundColor: '#2d334d',
          },
        },
      },
    },
  },
})

export default muiTheme
