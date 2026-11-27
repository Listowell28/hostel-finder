// frontend/src/App.jsx
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { BrowserRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ModernHeader from './components/ModernHeader';
import MobileSidebar from './components/MobileSidebar';
import CategoryFilter from './components/CategoryFilter';
import HorizontalHostelScroll from './components/HorizontalHostelScroll';
import AdBanner from './components/AdBanner';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import AdManagement from './AdManagement';
import PremiumManager from './components/PremiumManager';
import SupportDialog from './components/SupportDialog';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import PullToRefresh from './components/PullToRefresh';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import ForgotPassword from './ForgotPassword';
import {
  Typography,
  Button,
  Paper,
  Box,
  TextField,
  Card,
  CardContent,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Alert,
  BottomNavigation,
  BottomNavigationAction,
  Drawer,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Divider,
  Avatar,
  Chip,
  useMediaQuery,
  useTheme,
  IconButton,
  CardMedia,
  Rating,
  InputAdornment
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import HomeIcon from '@mui/icons-material/Home';
import BookOnlineIcon from '@mui/icons-material/BookOnline';
import StarIcon from '@mui/icons-material/Star';
import PersonIcon from '@mui/icons-material/Person';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import DashboardIcon from '@mui/icons-material/Dashboard';
import HotelIcon from '@mui/icons-material/Hotel';
import ReviewsIcon from '@mui/icons-material/Reviews';
import ChatIcon from '@mui/icons-material/Chat';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import PhoneIcon from '@mui/icons-material/Phone';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import BedIcon from '@mui/icons-material/Bed';
import BathtubIcon from '@mui/icons-material/Bathtub';
import SquareFootIcon from '@mui/icons-material/SquareFoot';
import VerifiedIcon from '@mui/icons-material/Verified';
import { Menu, MenuItem } from '@mui/material';

// ===== IMPORT COMPONENTS =====
import Login from './login';
import AddHostel from './AddHostel';
import MyBookings from './MyBookings';
import Reviews from './reviews';
import AdminDashboard from './AdminDashboard';
import MyProperties from './MyProperties';
import Profile from './Profile';
import LanguageSwitcher from './languageswitcher';
import HostelMapLeaflet from './HostelMapLeaflet';
import SocialCallback from './SocialCallback';
import Chat from './Chat';
import HostelDetails from './HostelDetails';
import LoadingScreen from './components/LoadingScreen';
import BookingDetails from './BookingDetails';
import LiveChat from './components/LiveChat';
import Wishlist from './Wishlist';
// ✅ NEW: Owner Profile Page
import OwnerProfile from './OwnerProfile';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// ============================================
// BACK TO HOME BUTTON
// ============================================
const BackToHomeButton = () => {
  const locationPath = useLocation();
  const navigate = useNavigate();

  if (locationPath.pathname === '/') return null;

  return (
    <Button
      variant="outlined"
      size="small"
      onClick={() => navigate('/')}
      startIcon={<span>←</span>}
      sx={{
        borderRadius: 50,
        borderColor: '#e94560',
        color: '#e94560',
        px: 2,
        py: 0.5,
        fontSize: '12px',
        fontWeight: 600,
        textTransform: 'none',
        '&:hover': {
          bgcolor: 'rgba(233,69,96,0.05)',
          borderColor: '#c73652'
        }
      }}
    >
      Back to Home
    </Button>
  );
};

// ============================================
// HOME PAGE COMPONENT
// ============================================
function HomePage() {
  const { t } = useTranslation();
  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [user, setUser] = useState(null);
  const [location, setLocation] = useState('Kumasi, Ghana');
  const [showMap, setShowMap] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('darkMode') === 'true';
  });
  const [showDeveloperInfo, setShowDeveloperInfo] = useState(false);
  const [isAppLoading, setIsAppLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paymentDialog, setPaymentDialog] = useState(null);
  
  // ✅ CATEGORY STATE
  const [selectedCategory, setSelectedCategory] = useState('all');

  // ✅ SUPPORT STATE
  const [supportOpen, setSupportOpen] = useState(false);

  // ✅ PULL TO REFRESH STATE
  const [refreshing, setRefreshing] = useState(false);

  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // ===== MENU STATE =====
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  const handleMenuClick = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  // ===== BOOKING STATE =====
  const [bookingDialog, setBookingDialog] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [roomType, setRoomType] = useState('');
  const [guests, setGuests] = useState(1);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);

  const toggleDarkMode = () => {
    setDarkMode(!darkMode);
    localStorage.setItem('darkMode', !darkMode);
    handleMenuClose();
  };

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
    fetchHostels();
    
    const timer = setTimeout(() => {
      setIsAppLoading(false);
    }, 2000);

    return () => clearTimeout(timer);
  }, []);

  const fetchHostels = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_URL}/api/hostels`);
      const data = await res.json();
      setHostels(data);
      setLoading(false);
    } catch (err) {
      console.error('Error fetching hostels:', err);
      setLoading(false);
    }
  };

  const fetchRooms = async (hostelId) => {
    try {
      const res = await fetch(`${API_URL}/api/hostels/${hostelId}/rooms`);
      const data = await res.json();
      setRooms(data);
    } catch (err) {
      console.error('Error fetching rooms:', err);
      setRooms([]);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    handleMenuClose();
    window.location.href = '/';
  };

  const handleBookNow = (hostel) => {
    console.log(' Book Now clicked for:', hostel.name);
    setBookingDialog(hostel);
    setPhoneNumber('');
    setRoomType('');
    setGuests(1);
    setBookingError('');
    setBookingSuccess('');
    setSelectedRoom(null);
    fetchRooms(hostel.id);
  };

  const handleConfirmBooking = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setBookingError('Please login first');
      return;
    }

    if (!phoneNumber) {
      setBookingError('Please enter your phone number');
      return;
    }

    if (!roomType) {
      setBookingError('Please select a room type');
      return;
    }

    const phoneRegex = /^(0\d{9}|233\d{9})$/;
    if (!phoneRegex.test(phoneNumber)) {
      setBookingError('Please enter a valid Ghana phone number (e.g., 0244123456)');
      return;
    }

    setBookingLoading(true);
    setBookingError('');

    try {
      let guestsCount = 1;
      if (roomType === '2 in a room') guestsCount = 2;
      else if (roomType === '3 in a room') guestsCount = 3;

      const res = await fetch(`${API_URL}/api/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          hostel_id: bookingDialog.id,
          phone_number: phoneNumber,
          room_type: roomType,
          guests: guestsCount
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to book');

      setBookingSuccess('Booking confirmed!');
      setTimeout(() => {
        setBookingDialog(null);
        setSelectedRoom(null);
        setRooms([]);
        setPhoneNumber('');
        setRoomType('');
        window.location.href = '/my-bookings';
      }, 1500);
    } catch (err) {
      setBookingError(err.message);
    } finally {
      setBookingLoading(false);
    }
  };

  // ✅ PULL TO REFRESH HANDLER
  const handlePullRefresh = async () => {
    console.log(' Pull to refresh triggered');
    setRefreshing(true);
    
    try {
      await fetchHostels();
      console.log(' Refresh complete');
    } catch (err) {
      console.error('Refresh error:', err);
    } finally {
      setRefreshing(false);
    }
  };

  // ✅ FILTERED HOSTELS WITH CATEGORY AND PREMIUM SORTING
  const getFilteredHostels = () => {
    let filtered = hostels;
    
    if (searchTerm) {
      filtered = filtered.filter(hostel =>
        hostel.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        hostel.city?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    
    if (selectedCategory !== 'all') {
      filtered = filtered.filter(hostel => 
        hostel.category === selectedCategory
      );
    }
    
    // ✅ PREMIUM SORTING: VIP first, Premium second, then regular
    filtered = filtered.sort((a, b) => {
      const getOrder = (h) => {
        if (h.premium_tier === 'vip') return 0;
        if (h.is_premium) return 1;
        return 2;
      };
      return getOrder(a) - getOrder(b);
    });
    
    return filtered;
  };

  const filteredHostels = getFilteredHostels();

  // ============================================
  // ✅ HOSTEL CARD - WITH PREMIUM BADGE, WISHLIST & OWNER INFO
  // ============================================
  const HostelCard = ({ hostel }) => {
    const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
    
    // ✅ WISHLIST STATE
    const [isWishlisted, setIsWishlisted] = useState(false);
    const [wishlistLoading, setWishlistLoading] = useState(false);

    // ✅ ROOM TYPE STATE
    const [selectedRoomType, setSelectedRoomType] = useState('1 in a room');

    // ✅ GET PRICE BASED ON ROOM TYPE
    const getRoomPrice = (roomType) => {
      if (!hostel.rooms || hostel.rooms.length === 0) {
        return hostel.price_per_year || 0;
      }
      
      const room = hostel.rooms[0];
      switch(roomType) {
        case '1 in a room':
          return room.price_1_in_room || room.price * 1.5;
        case '2 in a room':
          return room.price_2_in_room || room.price;
        case '3 in a room':
          return room.price_3_in_room || room.price * 0.7;
        default:
          return room.price || 0;
      }
    };

    const currentPrice = getRoomPrice(selectedRoomType);

    const getImageUrl = () => {
      if (hostel.images && hostel.images.length > 0) {
        const img = hostel.images[0];
        if (img.startsWith('http')) return img;
        if (img.startsWith('/uploads')) return `${API_URL}${img}`;
        return img;
      }
      return null;
    };

    const displayAmenities = hostel.amenities && hostel.amenities.length > 0 
      ? hostel.amenities 
      : ['Free WiFi', 'Parking', 'Air Conditioning', 'TV', 'Kitchen'];

    const roomCount = hostel.rooms?.length || Math.floor(Math.random() * 5) + 1;
    const bathroomCount = Math.floor(roomCount / 2) + 1;
    const sqft = (roomCount * 150) + 50;

    // ✅ CHECK WISHLIST STATUS
    useEffect(() => {
      checkWishlistStatus();
    }, [hostel.id]);

    const checkWishlistStatus = async () => {
      const token = localStorage.getItem('token');
      if (!token) return;

      try {
        const res = await fetch(`${API_URL}/api/wishlist/check/${hostel.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        setIsWishlisted(data.isWishlisted);
      } catch (err) {
        console.error('Error checking wishlist:', err);
      }
    };

    // ✅ TOGGLE WISHLIST
    const toggleWishlist = async (e) => {
      e.stopPropagation();
      e.preventDefault();

      const token = localStorage.getItem('token');
      if (!token) {
        alert('Please login to save favorites');
        navigate('/login');
        return;
      }

      setWishlistLoading(true);

      try {
        const res = await fetch(`${API_URL}/api/wishlist/toggle`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ hostelId: hostel.id })
        });

        const data = await res.json();
        setIsWishlisted(data.isWishlisted);
        
        if (data.isWishlisted) {
          console.log('❤️ Added to wishlist');
        } else {
          console.log('💔 Removed from wishlist');
        }
      } catch (err) {
        console.error('Error toggling wishlist:', err);
      } finally {
        setWishlistLoading(false);
      }
    };

    const handleCardClick = (e) => {
      if (e.target.closest('button')) {
        return;
      }
      navigate(`/hostel/${hostel.id}`);
    };

    const onBookNow = (e) => {
      e.stopPropagation();
      e.preventDefault();
      console.log(' Book Now clicked for:', hostel.name);
      if (hostel.available !== false) {
        handleBookNow(hostel);
      } else {
        alert('This hostel is currently unavailable.');
      }
    };

    return (
      <Card
        onClick={handleCardClick}
        sx={{
          borderRadius: 4,
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0,0,0,0.08)',
          transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
          cursor: 'pointer',
          height: 440,
          display: 'flex',
          flexDirection: 'column',
          bgcolor: darkMode ? '#1e1e1e' : '#ffffff',
          position: 'relative',
          '&:hover': {
            transform: 'translateY(-8px)',
            boxShadow: '0 20px 60px rgba(233,69,96,0.15)',
            '& .hostel-image-overlay': {
              opacity: 1,
            }
          }
        }}
      >
        {/* Image Section */}
        <Box sx={{ 
          position: 'relative', 
          height: 200,
          flexShrink: 0,
          bgcolor: darkMode ? '#2d2d2d' : '#f0f2f5',
          overflow: 'hidden'
        }}>
          {getImageUrl() ? (
            <>
              <img
                src={getImageUrl()}
                alt={hostel.name}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transition: 'transform 0.5s ease'
                }}
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
              <Box
                className="hostel-image-overlay"
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.6) 100%)',
                  opacity: 0,
                  transition: 'opacity 0.3s ease',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Button
                  variant="contained"
                  size="medium"
                  sx={{
                    bgcolor: '#e94560',
                    borderRadius: 50,
                    px: 4,
                    py: 1,
                    fontWeight: 700,
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#c73652' }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/hostel/${hostel.id}`);
                  }}
                >
                  View Details
                </Button>
              </Box>
            </>
          ) : (
            <Box sx={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: darkMode ? '#2d2d2d' : '#f0f2f5'
            }}>
              <HotelIcon sx={{ fontSize: 60, color: darkMode ? '#444' : '#ccc' }} />
            </Box>
          )}

          {/* ✅ WISHLIST BUTTON - Top Right */}
          <IconButton
            onClick={toggleWishlist}
            disabled={wishlistLoading}
            sx={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 10,
              bgcolor: 'rgba(0,0,0,0.5)',
              backdropFilter: 'blur(4px)',
              width: 32,
              height: 32,
              '&:hover': {
                bgcolor: 'rgba(0,0,0,0.7)'
              }
            }}
          >
            {isWishlisted ? (
              <FavoriteIcon sx={{ color: '#e94560', fontSize: 18 }} />
            ) : (
              <FavoriteBorderIcon sx={{ color: 'white', fontSize: 18 }} />
            )}
          </IconButton>

          {/* ✅ PREMIUM BADGE - Top Left */}
          {hostel.is_premium && (
            <Box
              sx={{
                position: 'absolute',
                top: 10,
                left: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                bgcolor: hostel.premium_tier === 'vip' ? '#ffd700' : '#e94560',
                color: 'white',
                px: 1.2,
                py: 0.4,
                borderRadius: 2,
                fontSize: '9px',
                fontWeight: 700,
                boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                zIndex: 5,
                letterSpacing: '0.3px'
              }}
            >
              {hostel.premium_tier === 'vip' ? ' VIP' : ' Premium'}
            </Box>
          )}

          {/* ✅ RATING BADGE - Top Center */}
          <Box
            sx={{
              position: 'absolute',
              top: 10,
              left: '50%',
              transform: 'translateX(-50%)',
              bgcolor: 'rgba(0,0,0,0.7)',
              color: '#ffd700',
              px: 1.5,
              py: 0.4,
              borderRadius: 2,
              fontSize: '11px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 0.3,
              backdropFilter: 'blur(4px)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
              zIndex: 5
            }}
          >
            <StarIcon sx={{ fontSize: 12, color: '#ffd700' }} />
            {hostel.rating || '4.9'}
          </Box>

          {/* ✅ PRICE BADGE - DYNAMIC BASED ON ROOM TYPE */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 12,
              left: 12,
              bgcolor: 'rgba(0,0,0,0.7)',
              color: 'white',
              px: 1.5,
              py: 0.5,
              borderRadius: 3,
              fontWeight: 700,
              fontSize: '13px',
              backdropFilter: 'blur(8px)',
              boxShadow: '0 2px 12px rgba(0,0,0,0.3)',
              display: 'flex',
              alignItems: 'baseline',
              gap: 0.2,
              zIndex: 5
            }}
          >
            GH₵{Math.round(currentPrice)}
            <Typography
              component="span"
              sx={{
                fontSize: '11px',
                fontWeight: 400,
                color: 'rgba(255,255,255,0.7)',
                ml: 0.3
              }}
            >
              /year
            </Typography>
          </Box>

          {/* ✅ AVAILABILITY BADGE - Bottom Right */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 12,
              right: 12,
              bgcolor: hostel.available !== false ? 'rgba(76,175,80,0.9)' : 'rgba(233,69,96,0.9)',
              color: 'white',
              px: 1.2,
              py: 0.4,
              borderRadius: 2,
              fontSize: '9px',
              fontWeight: 600,
              backdropFilter: 'blur(4px)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
              zIndex: 5
            }}
          >
            {hostel.available !== false ? 'Available' : 'Unavailable'}
          </Box>
        </Box>

        {/* Content Section */}
        <CardContent sx={{ 
          p: 2.5,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          bgcolor: darkMode ? '#1e1e1e' : '#ffffff'
        }}>
          <Box>
            <Typography
              variant="h6"
              sx={{
                fontWeight: 700,
                color: darkMode ? 'white' : '#1a1a2e',
                fontSize: '1.1rem',
                mb: 0.5,
                display: '-webkit-box',
                WebkitLineClamp: 1,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden'
              }}
            >
              {hostel.name}
            </Typography>

            <Typography
              variant="caption"
              sx={{
                color: '#e94560',
                fontWeight: 600,
                fontSize: '0.75rem',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                display: 'block',
                mb: 0.5
              }}
            >
              {hostel.category || 'Deluxe Room'} • {hostel.type || 'Premium'}
            </Typography>

            {/* ✅ NEW: OWNER INFO - "Managed by [Owner]" */}
            {hostel.owner_name && (
              <Box
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (hostel.owner_id) {
                    navigate(`/owner/${hostel.owner_id}`);
                  }
                }}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
                  mb: 1,
                  px: 0.8,
                  py: 0.3,
                  borderRadius: 1.5,
                  bgcolor: darkMode ? 'rgba(233,69,96,0.1)' : 'rgba(233,69,96,0.06)',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  '&:hover': {
                    bgcolor: darkMode ? 'rgba(233,69,96,0.2)' : 'rgba(233,69,96,0.12)',
                    '& .owner-name': { color: '#c73652' }
                  }
                }}
              >
                <VerifiedIcon sx={{ fontSize: 12, color: '#4caf50' }} />
                <Typography
                  className="owner-name"
                  variant="caption"
                  sx={{
                    color: darkMode ? '#b0b0b0' : '#6b7a8f',
                    fontSize: '0.68rem',
                    fontWeight: 500,
                    transition: 'color 0.2s',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 160
                  }}
                >
                  By <strong>{hostel.owner_name}</strong>
                </Typography>
              </Box>
            )}

            <Box sx={{ 
              display: 'flex', 
              gap: 2, 
              alignItems: 'center',
              mb: 1.5,
              flexWrap: 'wrap'
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <BedIcon sx={{ fontSize: 16, color: '#8892b0' }} />
                <Typography variant="body2" sx={{ color: darkMode ? '#b0b0b0' : '#6b7a8f', fontSize: '0.85rem' }}>
                  {roomCount} {roomCount === 1 ? 'Bed' : 'Beds'}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <BathtubIcon sx={{ fontSize: 16, color: '#8892b0' }} />
                <Typography variant="body2" sx={{ color: darkMode ? '#b0b0b0' : '#6b7a8f', fontSize: '0.85rem' }}>
                  {bathroomCount} {bathroomCount === 1 ? 'Bath' : 'Baths'}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <SquareFootIcon sx={{ fontSize: 16, color: '#8892b0' }} />
                <Typography variant="body2" sx={{ color: darkMode ? '#b0b0b0' : '#6b7a8f', fontSize: '0.85rem' }}>
                  {sqft} sqft
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1.5 }}>
              {displayAmenities.slice(0, 4).map((amenity, i) => (
                <Chip
                  key={i}
                  label={amenity}
                  size="small"
                  sx={{
                    bgcolor: darkMode ? 'rgba(255,255,255,0.08)' : '#f5f7fa',
                    color: darkMode ? '#b0b0b0' : '#6b7a8f',
                    fontSize: '0.65rem',
                    height: 24,
                    fontWeight: 500,
                    borderRadius: 1.5,
                    '& .MuiChip-label': { px: 1 }
                  }}
                />
              ))}
              {displayAmenities.length > 4 && (
                <Chip
                  label={`+${displayAmenities.length - 4}`}
                  size="small"
                  sx={{
                    bgcolor: '#e94560',
                    color: 'white',
                    fontSize: '0.65rem',
                    height: 24,
                    fontWeight: 600,
                    borderRadius: 1.5
                  }}
                />
              )}
            </Box>
          </Box>

          {/* ✅ ROOM TYPE SELECTOR */}
          {hostel.rooms && hostel.rooms.length > 0 && (
            <Box sx={{ display: 'flex', gap: 0.5, mb: 1.5, flexWrap: 'wrap' }}>
              {['1 in a room', '2 in a room', '3 in a room'].map((type) => (
                <Chip
                  key={type}
                  label={type.replace(' in a room', '')}
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSelectedRoomType(type);
                  }}
                  sx={{
                    height: 22,
                    fontSize: '0.6rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    bgcolor: selectedRoomType === type
                      ? '#e94560'
                      : darkMode ? 'rgba(255,255,255,0.08)' : '#f5f7fa',
                    color: selectedRoomType === type
                      ? 'white'
                      : darkMode ? '#b0b0b0' : '#6b7a8f',
                    '&:hover': {
                      bgcolor: selectedRoomType === type ? '#c73652' : 'rgba(233,69,96,0.1)'
                    }
                  }}
                />
              ))}
            </Box>
          )}

          {/* Book Now Button */}
          {user ? (
            (user?.role === 'student' || user?.role === 'admin' || user?.role === 'owner') && (
              <Button
                fullWidth
                variant="contained"
                size="medium"
                onClick={onBookNow}
                disabled={hostel.available === false}
                sx={{
                  borderRadius: 2,
                  py: 1,
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  textTransform: 'none',
                  bgcolor: '#e94560',
                  boxShadow: '0 4px 14px rgba(233,69,96,0.3)',
                  '&:hover': {
                    bgcolor: '#c73652',
                    boxShadow: '0 6px 20px rgba(233,69,96,0.4)'
                  },
                  '&:disabled': {
                    bgcolor: darkMode ? 'rgba(255,255,255,0.1)' : '#e0e0e0',
                    color: darkMode ? '#666' : '#999'
                  }
                }}
              >
                {hostel.available === false ? 'Unavailable' : 'Book Now'}
              </Button>
            )
          ) : (
            <Button
              fullWidth
              variant="contained"
              size="medium"
              onClick={(e) => {
                e.stopPropagation();
                navigate('/login');
              }}
              sx={{
                borderRadius: 2,
                py: 1,
                fontWeight: 700,
                fontSize: '0.85rem',
                textTransform: 'none',
                bgcolor: '#e94560',
                '&:hover': {
                  bgcolor: '#c73652'
                }
              }}
            >
              Login to Book
            </Button>
          )}
        </CardContent>
      </Card>
    );
  };

  // Loading Screen
  if (isAppLoading) {
    return <LoadingScreen />;
  }

  return (
    <Box sx={{ 
      minHeight: '100vh', 
      bgcolor: darkMode ? '#121212' : '#fafbfc',
      transition: 'background-color 0.3s'
    }}>
      {/* Modern Header */}
      <ModernHeader
        darkMode={darkMode}
        toggleDarkMode={toggleDarkMode}
        user={user}
        onLogout={handleLogout}
        onMenuClick={() => setSidebarOpen(true)}
        onSupportClick={() => setSupportOpen(true)}
      />

      {/* Main Content */}
      <Box sx={{ pt: { xs: 8, md: 10 } }}>
        {/* Hero Section */}
        <Box
          sx={{
            background: darkMode 
              ? 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)'
              : 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
            color: 'white',
            py: { xs: 6, md: 10 },
            px: 2,
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          <Box sx={{ maxWidth: 1200, mx: 'auto', textAlign: 'center', position: 'relative', zIndex: 2 }}>
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <Typography
                variant="h2"
                sx={{
                  fontWeight: 800,
                  fontSize: { xs: '2rem', md: '3.5rem' },
                  mb: 2,
                  background: 'linear-gradient(135deg, #ffffff 0%, #e94560 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text'
                }}
              >
                Find Your Perfect Hostel
              </Typography>
              <Typography
                variant="h6"
                sx={{
                  color: '#8892b0',
                  fontWeight: 400,
                  mb: 4,
                  fontSize: { xs: '1rem', md: '1.25rem' }
                }}
              >
                Discover comfortable, affordable hostels near your campus
              </Typography>

              {/* Search Bar */}
              <Paper
                elevation={0}
                sx={{
                  maxWidth: 600,
                  mx: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  borderRadius: 50,
                  px: 2,
                  py: 0.5,
                  bgcolor: 'rgba(255,255,255,0.95)',
                  backdropFilter: 'blur(10px)',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.2)'
                }}
              >
                <SearchIcon sx={{ color: '#8892b0', ml: 1 }} />
                <TextField
                  fullWidth
                  placeholder="Search by hostel name or city..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  variant="standard"
                  InputProps={{ disableUnderline: true }}
                  sx={{
                    px: 1,
                    '& input': { color: '#1a1a2e', py: 1 }
                  }}
                />
                <Button
                  variant="contained"
                  sx={{
                    borderRadius: 50,
                    bgcolor: '#e94560',
                    px: 3,
                    py: 1,
                    fontWeight: 700,
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#c73652' }
                  }}
                >
                  Search
                </Button>
              </Paper>
            </motion.div>
          </Box>
        </Box>

        {/* Category Filter */}
        <Box sx={{ maxWidth: 1200, mx: 'auto', px: 2, py: 4 }}>
          <CategoryFilter
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            darkMode={darkMode}
          />
        </Box>

        {/* Ad Banner */}
        <Box sx={{ maxWidth: 1200, mx: 'auto', px: 2, mb: 3 }}>
          <AdBanner position="home-top" darkMode={darkMode} />
        </Box>

        {/* Hostels Grid */}
        <Box sx={{ maxWidth: 1200, mx: 'auto', px: 2, pb: 8 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 800,
                color: darkMode ? 'white' : '#1a1a2e',
                display: 'flex',
                alignItems: 'center',
                gap: 1
              }}
            >
              <TrendingUpIcon sx={{ color: '#e94560' }} />
              {filteredHostels.length} {filteredHostels.length === 1 ? 'Hostel' : 'Hostels'} Found
            </Typography>
          </Box>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
              <Typography>Loading hostels...</Typography>
            </Box>
          ) : filteredHostels.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 8 }}>
              <HotelIcon sx={{ fontSize: 80, color: darkMode ? '#333' : '#ddd', mb: 2 }} />
              <Typography variant="h6" sx={{ color: darkMode ? '#b0b0b0' : '#666' }}>
                No hostels found
              </Typography>
              <Typography variant="body2" sx={{ color: darkMode ? '#8892b0' : '#999', mt: 1 }}>
                Try adjusting your search or category filter
              </Typography>
            </Box>
          ) : (
            <Grid container spacing={3}>
              {filteredHostels.map((hostel) => (
                <Grid item xs={12} sm={6} md={4} key={hostel.id}>
                  <HostelCard hostel={hostel} />
                </Grid>
              ))}
            </Grid>
          )}
        </Box>
      </Box>

      {/* Support Dialog */}
      <SupportDialog
        open={supportOpen}
        onClose={() => setSupportOpen(false)}
        user={user}
      />

      {/* Booking Dialog */}
      <Dialog
        open={Boolean(bookingDialog)}
        onClose={() => setBookingDialog(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          Book {bookingDialog?.name}
        </DialogTitle>
        <DialogContent>
          {bookingError && (
            <Alert severity="error" sx={{ mb: 2 }}>{bookingError}</Alert>
          )}
          {bookingSuccess && (
            <Alert severity="success" sx={{ mb: 2 }}>{bookingSuccess}</Alert>
          )}
          <TextField
            fullWidth
            label="Phone Number"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="0244123456"
            sx={{ mt: 2, mb: 2 }}
          />
          <TextField
            fullWidth
            select
            label="Room Type"
            value={roomType}
            onChange={(e) => setRoomType(e.target.value)}
            sx={{ mb: 2 }}
          >
            <MenuItem value="1 in a room">1 in a room</MenuItem>
            <MenuItem value="2 in a room">2 in a room</MenuItem>
            <MenuItem value="3 in a room">3 in a room</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setBookingDialog(null)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleConfirmBooking}
            disabled={bookingLoading}
            sx={{ bgcolor: '#e94560', '&:hover': { bgcolor: '#c73652' } }}
          >
            {bookingLoading ? 'Booking...' : 'Confirm Booking'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

// ============================================
// ✅ MAIN APP COMPONENT WITH ALL ROUTES
// ============================================
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/add-hostel" element={<AddHostel />} />
        <Route path="/my-bookings" element={<MyBookings />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/my-properties" element={<MyProperties />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/social-callback" element={<SocialCallback />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/hostel/:id" element={<HostelDetails />} />
        <Route path="/booking/:id" element={<BookingDetails />} />
        <Route path="/wishlist" element={<Wishlist />} />
        <Route path="/ad-management" element={<AdManagement />} />
        {/* ✅ NEW: Owner Profile Route */}
        <Route path="/owner/:ownerId" element={<OwnerProfile />} />
      </Routes>
    </BrowserRouter>
  );
}

export default app;