import React, { useState, useEffect, useCallback } from 'react';
import {
  TextField, MenuItem, ThemeProvider,
  createTheme,
  CssBaseline,
  Container,
  AppBar,
  Toolbar,
  Typography,
  Box,
  Button
} from '@mui/material';
import SignalMeter from './components/SignalMeter';
import PointingHelper from './components/PointingHelper';
import UpdatePrompt from './components/UpdatePrompt';
import { BUILD_HASH } from './buildVersion';

const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    success: { main: '#65CEFF' },
    error: { main: '#E9A3DA' },
    primary: {
      main: '#65CEFF',
    },
    secondary: {
      main: '#FFD166',
    },
    background: {
      default: '#1e1e1e',
      paper: '#2d2d2d',
    },
  },
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: {
          background: 'linear-gradient(135deg, #2d2d2d 0%, #3d3d3d 100%)',
        },
      },
    },
  },
});

const VERSION_CHECK_INTERVAL = 5 * 60 * 1000; // 5 minutes

function App() {
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const [dismissedUntil, setDismissedUntil] = useState(0);
  const [mount, setMount] = useState(() => localStorage.getItem('antennaMount') || 'fixed');
  const [bearings, setBearings] = useState({});
  const [showPointing, setShowPointing] = useState(false);

  const checkVersion = useCallback(async () => {
    // Skip if dev version or currently dismissed
    if (BUILD_HASH === 'dev') return;
    if (Date.now() < dismissedUntil) return;

    try {
      const response = await fetch('/api/version');
      const data = await response.json();

      if (data.hash && data.hash !== 'unknown' && data.hash !== BUILD_HASH) {
        console.log(`Version mismatch: client=${BUILD_HASH}, server=${data.hash}`);
        setShowUpdatePrompt(true);
      }
    } catch (error) {
      console.error('Version check failed:', error);
    }
  }, [dismissedUntil]);

  useEffect(() => {
    // Check version on mount
    checkVersion();

    // Check periodically
    const interval = setInterval(checkVersion, VERSION_CHECK_INTERVAL);

    return () => clearInterval(interval);
  }, [checkVersion]);

  const handleDismiss = (dismissDuration) => {
    setShowUpdatePrompt(false);
    setDismissedUntil(Date.now() + dismissDuration);
  };

  return (
    <ThemeProvider theme={darkTheme}>
      <CssBaseline />
      {showUpdatePrompt && <UpdatePrompt onDismiss={handleDismiss} />}
      <Box sx={{ flexGrow: 1, pt: showUpdatePrompt ? '52px' : 0 }}>
        <AppBar position="static" elevation={0}>
          <Toolbar sx={{ minHeight: '48px !important', py: 0 }}>
            <Typography variant="h6" component="div" sx={{ flexGrow: 1, fontSize: '1.1rem' }}>
              HDHomeRun Signal
            </Typography>
          </Toolbar>
        </AppBar>
        <Container maxWidth="md" sx={{ mt: 1, px: 1 }}>
          <TextField select size="small" label="Antenna" value={mount} sx={{ my: 1, mr: 1, maxWidth: '100%' }}
            onChange={e => {
              setMount(e.target.value);
              localStorage.setItem('antennaMount', e.target.value);
            }}>
            <MenuItem value="fixed">ClearStream 2V / 4V · Fixed bar</MenuItem>
            <MenuItem value="separate">Loops + separately adjustable VHF bar</MenuItem>
            <MenuItem value="generic">Other antenna</MenuItem>
          </TextField>
          <Button size="small" onClick={() => setShowPointing(!showPointing)} aria-expanded={showPointing}>
            {showPointing ? 'Hide antenna pointing guide' : 'Antenna pointing guide (U.S.)'}
          </Button>
          {showPointing && <PointingHelper mount={mount} setBearings={setBearings} />}
          <SignalMeter mount={mount} bearings={bearings} />
        </Container>
      </Box>
    </ThemeProvider>
  );
}

export default App;