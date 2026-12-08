// frontend/src/components/ModernHeader.jsx
import { AppBar, Toolbar, IconButton, Typography, Avatar, Box, Button } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { useNavigate } from 'react-router-dom';

function ModernHeader({ user, onMenuClick, darkMode }) {
  const navigate = useNavigate();

  return (
    <AppBar 
      position="sticky" 
      elevation={0}
      sx={{ 
        bgcolor: darkMode ? '#1e1e1e' : '#ffffff', 
        color: darkMode ? 'white' : '#1a1a2e',
        borderBottom: darkMode ? '1px solid rgba(255,255,255,0.05)' : '1px solid rgba(0,0,0,0.05)'
      }}
    >
      <Toolbar sx={{ justifyContent: 'space-between', minHeight: '64px !important' }}>
        
        {/* Left: Menu Icon & Logo */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <IconButton edge="start" onClick={onMenuClick} sx={{ color: 'inherit' }}>
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: '-0.5px' }}>
            Hostel<span style={{ color: '#e94560' }}>Finder</span>
          </Typography>
        </Box>

        {/* Right: User Avatar / Login Button */}
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          {user ? (
            <Avatar 
              src={user.avatar || ''} 
              onClick={() => navigate('/profile')}
              sx={{ 
                width: 38, 
                height: 38, 
                bgcolor: '#e94560', 
                fontWeight: 600,
                cursor: 'pointer',
                border: '2px solid white',
                boxShadow: '0 2px 10px rgba(0,0,0,0.1)'
              }}
            >
              {user.full_name?.charAt(0) || 'U'}
            </Avatar>
          ) : (
            <Button
              variant="contained"
              onClick={() => navigate('/login')}
              sx={{
                bgcolor: '#e94560',
                borderRadius: '50px',
                px: 3,
                py: 0.8,
                fontSize: '0.85rem',
                textTransform: 'none',
                fontWeight: 600,
                '&:hover': { bgcolor: '#c73652' }
              }}
            >
              Login
            </Button>
          )}
        </Box>

      </Toolbar>
    </AppBar>
  );
}

export default ModernHeader;