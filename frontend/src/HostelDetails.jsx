// frontend/src/pages/HostelDetails.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Chip, Grid, Divider,
  Rating, CircularProgress, Alert, IconButton, Container,
  ImageList, ImageListItem, Card, CardContent, Dialog,
  DialogTitle, DialogContent, DialogActions, TextField,
  useMediaQuery, useTheme, Avatar
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  LocationOn as LocationOnIcon,
  Bed as BedIcon,
  Bathtub as BathtubIcon,
  Tv as TvIcon,
  Wifi as WifiIcon,
  FitnessCenter as FitnessCenterIcon,
  Kitchen as KitchenIcon,
  LocalParking as ParkingIcon,
  Share as ShareIcon,
  People as PeopleIcon,
  CheckCircle as CheckCircleIcon,
  AddPhotoAlternate as AddPhotoIcon,
  Verified as VerifiedIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  ArrowForward as ArrowForwardIcon
} from '@mui/icons-material';
import ImageGallery from './ImageGallery';
import Reviews from './reviews';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// ✅ Normalize image URLs (relative /uploads/... → absolute)
const resolveImageUrl = (img) => {
  if (!img) return '';
  if (img.startsWith('http')) return img;
  if (img.startsWith('/uploads')) return `${API_URL}${img}`;
  return img;
};

function HostelDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [hostel, setHostel] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [error, setError] = useState('');
  const [user, setUser] = useState(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  // ✅ BOOKING STATE
  const [bookingDialog, setBookingDialog] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [roomType, setRoomType] = useState('1 in a room');
  const [selectedPrice, setSelectedPrice] = useState(0);
  const [selectedRoomId, setSelectedRoomId] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);

  // ✅ IMAGE UPLOAD STATE
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try { setUser(JSON.parse(storedUser)); } catch (e) { setUser(null); }
    }
    fetchHostelDetails();
    fetchRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchHostelDetails = async () => {
    try {
      const res = await fetch(`${API_URL}/api/hostels/${id}`);
      if (!res.ok) throw new Error('Hostel not found');
      const data = await res.json();
      setHostel(data);
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const fetchRooms = async () => {
    try {
      const res = await fetch(`${API_URL}/api/hostels/${id}/rooms`);
      if (!res.ok) throw new Error('No rooms found');
      const data = await res.json();
      setRooms(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0) {
        setSelectedPrice(getRoomPrice('1 in a room', data[0]));
        setSelectedRoomId(data[0].id);
      }
      setLoadingRooms(false);
    } catch (err) {
      console.error('Error fetching rooms:', err);
      setLoadingRooms(false);
    }
  };

  // ✅ Returns the specific room prices (no random fallbacks)
  const getRoomPrice = (type, room) => {
    if (!room) return 0;
    switch (type) {
      case '1 in a room':
        return parseFloat(room.price_1_in_room) || 0;
      case '2 in a room':
        return parseFloat(room.price_2_in_room) || 0;
      case '3 in a room':
        return parseFloat(room.price_3_in_room) || 0;
      default:
        return 0;
    }
  };

  // ✅ Reusable reset
  const resetBookingState = () => {
    setPhoneNumber('');
    setRoomType('1 in a room');
    setBookingError('');
    setBookingSuccess('');
    if (rooms.length > 0) {
      setSelectedPrice(getRoomPrice('1 in a room', rooms[0]));
      setSelectedRoomId(rooms[0].id);
    } else {
      setSelectedPrice(0);
      setSelectedRoomId(null);
    }
  };

  // ✅ OPEN BOOKING DIALOG
  const handleBookNow = (room = null) => {
    if (!user) {
      navigate('/login');
      return;
    }
    setBookingDialog(true);

    const targetRoom = room || rooms[0];

    if (targetRoom) {
      const defaultType = '1 in a room';
      setRoomType(defaultType);
      setSelectedPrice(getRoomPrice(defaultType, targetRoom));
      setSelectedRoomId(targetRoom.id);
    } else {
      setRoomType('1 in a room');
      setSelectedPrice(0);
      setSelectedRoomId(null);
    }

    setPhoneNumber('');
    setBookingError('');
    setBookingSuccess('');
  };

  // ✅ CONFIRM BOOKING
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

    if (!hostel?.id) {
      setBookingError('Hostel information missing');
      return;
    }

    // If a room exists, room_id must be set
    if (rooms.length > 0 && !selectedRoomId) {
      setBookingError('Please select a room');
      return;
    }

    const phoneRegex = /^(0\d{9}|233\d{9})$/;
    if (!phoneRegex.test(phoneNumber)) {
      setBookingError('Please enter a valid Ghana phone number');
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
          hostel_id: hostel.id,
          room_id: selectedRoomId,
          phone_number: phoneNumber,
          room_type: roomType,
          total_price: selectedPrice,
          guests: guestsCount
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to book');

      setBookingSuccess('✅ Booking confirmed!');
      setTimeout(() => {
        setBookingDialog(false);
        resetBookingState();
        navigate('/my-bookings');
      }, 1500);

    } catch (err) {
      setBookingError(err.message);
    } finally {
      setBookingLoading(false);
    }
  };

  // ✅ HANDLE IMAGE UPLOAD
  const handleImageUpload = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const token = localStorage.getItem('token');
    if (!token) {
      setUploadError('Please login first');
      return;
    }

    setUploadingImages(true);
    setUploadError('');

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('images', files[i]);
    }

    try {
      const res = await fetch(`${API_URL}/api/upload/multiple`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      const imageUrls = data.imageUrls || data.images?.map(img => img.url) || [];

      const updatedHostel = {
        ...hostel,
        images: [...(hostel.images || []), ...imageUrls]
      };

      const updateRes = await fetch(`${API_URL}/api/hostels/${hostel.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          images: updatedHostel.images
        })
      });

      if (!updateRes.ok) throw new Error('Failed to update hostel');

      setHostel(updatedHostel);
      alert('Images uploaded successfully!');

    } catch (err) {
      setUploadError(err.message);
      alert('Upload failed: ' + err.message);
    } finally {
      setUploadingImages(false);
      event.target.value = '';
    }
  };

  const handleImageClick = (index) => {
    setSelectedImageIndex(index);
    setGalleryOpen(true);
  };

  // ✅ Share button (was dead before)
  const handleShare = async () => {
    const shareData = {
      title: hostel?.name || 'HostelFinder',
      text: `Check out ${hostel?.name} on HostelFinder`,
      url: window.location.href
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        alert('Link copied to clipboard!');
      }
    } catch (err) {
      // user cancelled — no-op
    }
  };

  const getAmenityIcon = (amenity) => {
    const icons = {
      'WiFi': <WifiIcon />,
      'TV': <TvIcon />,
      'Kitchen': <KitchenIcon />,
      'Parking': <ParkingIcon />,
      'Gym': <FitnessCenterIcon />,
      'Bath': <BathtubIcon />,
      'Room': <BedIcon />
    };
    return icons[amenity] || <BedIcon />;
  };

  const getRoomTypeLabel = (type) => {
    const types = {
      'single': 'Single Room',
      'double': 'Double Room',
      'twin': 'Twin Room',
      'dorm': 'Dormitory',
      'suite': 'Suite',
      'studio': 'Studio'
    };
    return types[type] || type;
  };

  const getRoomTypeColor = (type) => {
    const colors = {
      'single': 'primary',
      'double': 'success',
      'twin': 'info',
      'dorm': 'warning',
      'suite': 'error',
      'studio': 'secondary'
    };
    return colors[type] || 'default';
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress sx={{ color: '#e94560' }} />
      </Box>
    );
  }

  if (error || !hostel) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">{error || 'Hostel not found'}</Alert>
        <Button onClick={() => navigate('/')} sx={{ mt: 2, borderRadius: 50 }}>
          Back to Home
        </Button>
      </Box>
    );
  }

  // ✅ Calculate lowest room price to display in the header
  let startingPrice = parseFloat(hostel.price_per_year) || 0;
  if (rooms.length > 0) {
    const p1 = getRoomPrice('1 in a room', rooms[0]);
    const p2 = getRoomPrice('2 in a room', rooms[0]);
    const p3 = getRoomPrice('3 in a room', rooms[0]);
    const validPrices = [p1, p2, p3].filter(p => p > 0);
    if (validPrices.length > 0) {
      startingPrice = Math.min(...validPrices);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f5f7fa', pb: 4 }}>
      {/* Header */}
      <Box
        sx={{
          background: 'linear-gradient(135deg, #1a1a2e 0%, #0f3460 100%)',
          px: 3,
          pt: 3,
          pb: 4,
          color: 'white'
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <IconButton onClick={() => navigate(-1)} sx={{ color: 'white' }}>
            <ArrowBackIcon />
          </IconButton>
          <IconButton onClick={handleShare} sx={{ color: 'white' }}>
            <ShareIcon />
          </IconButton>
        </Box>
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          {hostel.name}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
          <LocationOnIcon sx={{ fontSize: 18, opacity: 0.7 }} />
          <Typography variant="body2" sx={{ opacity: 0.8 }}>
            {hostel.city}, {hostel.state || 'Ghana'}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Rating value={parseFloat(hostel.rating) || 0} readOnly size="small" sx={{ color: '#ffd700' }} />
            <Typography variant="body2">{hostel.rating || 'New'}</Typography>
          </Box>
          <Typography variant="body2" sx={{ opacity: 0.7 }}>
            {hostel.review_count || 0} reviews
          </Typography>
        </Box>

        {/* ✅ OWNER RIBBON - shown in header, links to owner profile */}
        {hostel.owner_name && (
          <Box
            onClick={() => hostel.owner_id && navigate(`/owner/${hostel.owner_id}`)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              mt: 2,
              px: 1.5,
              py: 0.6,
              borderRadius: 50,
              bgcolor: 'rgba(255,255,255,0.1)',
              backdropFilter: 'blur(8px)',
              cursor: 'pointer',
              transition: 'all 0.2s',
              '&:hover': {
                bgcolor: 'rgba(255,255,255,0.2)',
                '& .owner-ribbon-name': { color: '#e94560' }
              }
            }}
          >
            <Avatar
              sx={{
                width: 26,
                height: 26,
                bgcolor: '#e94560',
                fontSize: '0.8rem',
                fontWeight: 700
              }}
            >
              {hostel.owner_name.charAt(0).toUpperCase()}
            </Avatar>
            <VerifiedIcon sx={{ fontSize: 14, color: '#4caf50' }} />
            <Typography
              variant="caption"
              sx={{ color: 'white', fontSize: '0.75rem' }}
            >
              Managed by{' '}
              <span
                className="owner-ribbon-name"
                style={{ fontWeight: 700, transition: 'color 0.2s' }}
              >
                {hostel.owner_name}
              </span>
            </Typography>
          </Box>
        )}
      </Box>

      <Container maxWidth="lg" sx={{ mt: -2 }}>
        {/* Price & Book Now */}
        <Paper sx={{ p: 3, borderRadius: 3, mb: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 700, color: '#e94560' }}>
                From GH₵{startingPrice}
              </Typography>
              <Typography variant="caption" sx={{ color: '#8892b0' }}>
                per year
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              {hostel.available !== false ? (
                <Chip label="Available" color="success" sx={{ fontWeight: 600 }} />
              ) : (
                <Chip label="Unavailable" color="error" sx={{ fontWeight: 600 }} />
              )}
              {user ? (
                (user.role === 'student' || user.role === 'admin' || user.role === 'owner') && (
                  <Button
                    variant="contained"
                    onClick={() => handleBookNow()}
                    disabled={hostel.available === false}
                    sx={{
                      bgcolor: hostel.available !== false ? '#e94560' : '#666',
                      borderRadius: 50,
                      px: 4,
                      '&:hover': { bgcolor: hostel.available !== false ? '#c73652' : '#555' },
                      fontWeight: 600
                    }}
                  >
                    {hostel.available !== false ? 'Book Now' : 'Not Available'}
                  </Button>
                )
              ) : (
                <Button
                  variant="contained"
                  onClick={() => navigate('/login')}
                  sx={{
                    bgcolor: '#e94560',
                    borderRadius: 50,
                    px: 4,
                    '&:hover': { bgcolor: '#c73652' },
                    fontWeight: 600
                  }}
                >
                  Login to Book
                </Button>
              )}
            </Box>
          </Box>
        </Paper>

        {/* ✅ MEET THE OWNER CARD */}
        {hostel.owner_name && (
          <Paper sx={{ p: 3, borderRadius: 3, mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Meet the Owner
              </Typography>
              <Chip
                icon={<VerifiedIcon sx={{ fontSize: 14 }} />}
                label="Verified Owner"
                size="small"
                sx={{
                  bgcolor: 'rgba(76,175,80,0.1)',
                  color: '#4caf50',
                  fontWeight: 600,
                  '& .MuiChip-icon': { color: '#4caf50' }
                }}
              />
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Avatar
                sx={{
                  width: 64,
                  height: 64,
                  bgcolor: '#e94560',
                  fontSize: '1.6rem',
                  fontWeight: 700,
                  boxShadow: '0 4px 14px rgba(233,69,96,0.3)'
                }}
              >
                {hostel.owner_name.charAt(0).toUpperCase()}
              </Avatar>

              <Box sx={{ flex: 1, minWidth: 200 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {hostel.owner_name}
                </Typography>
                <Typography variant="caption" sx={{ color: '#8892b0' }}>
                  Hostel Owner
                  {hostel.owner_since && ` • Member since ${new Date(hostel.owner_since).getFullYear()}`}
                </Typography>
              </Box>

              <Button
                variant="outlined"
                size="small"
                endIcon={<ArrowForwardIcon />}
                onClick={() => hostel.owner_id && navigate(`/owner/${hostel.owner_id}`)}
                sx={{
                  borderRadius: 50,
                  borderColor: '#e94560',
                  color: '#e94560',
                  textTransform: 'none',
                  fontWeight: 600,
                  '&:hover': {
                    bgcolor: 'rgba(233,69,96,0.05)',
                    borderColor: '#c73652'
                  }
                }}
              >
                View Profile
              </Button>
            </Box>

            {(hostel.owner_phone || hostel.owner_email) && (
              <>
                <Divider sx={{ my: 2 }} />
                <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2, flexWrap: 'wrap' }}>
                  {hostel.owner_phone && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <PhoneIcon sx={{ fontSize: 16, color: '#8892b0' }} />
                      <Typography variant="body2" sx={{ color: '#6b7a8f' }}>
                        {hostel.owner_phone}
                      </Typography>
                    </Box>
                  )}
                  {hostel.owner_email && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <EmailIcon sx={{ fontSize: 16, color: '#8892b0' }} />
                      <Typography variant="body2" sx={{ color: '#6b7a8f' }}>
                        {hostel.owner_email}
                      </Typography>
                    </Box>
                  )}
                </Box>
              </>
            )}
          </Paper>
        )}

        {/* Rooms Section */}
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
          Available Rooms
        </Typography>

        {loadingRooms ? (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <CircularProgress sx={{ color: '#e94560' }} />
          </Box>
        ) : rooms.length === 0 ? (
          <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3, mb: 3 }}>
            <Typography sx={{ color: '#8892b0' }}>
              No rooms available for this hostel yet.
            </Typography>
          </Paper>
        ) : (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            {rooms.map((room) => {
              const price1 = getRoomPrice('1 in a room', room);
              const price2 = getRoomPrice('2 in a room', room);
              const price3 = getRoomPrice('3 in a room', room);

              const validPrices = [price1, price2, price3].filter(p => p > 0);
              const minPrice = validPrices.length > 0 ? Math.min(...validPrices) : 0;

              return (
                <Grid item xs={12} sm={6} md={4} key={room.id}>
                  <Card sx={{ borderRadius: 3, overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.06)', transition: 'all 0.3s ease', '&:hover': { transform: 'translateY(-4px)', boxShadow: '0 12px 40px rgba(0,0,0,0.12)' } }}>
                    {room.images && room.images.length > 0 ? (
                      <img src={resolveImageUrl(room.images[0])} alt={room.name} style={{ width: '100%', height: 150, objectFit: 'cover' }} />
                    ) : (
                      <Box sx={{ width: '100%', height: 150, bgcolor: '#f0f2f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <BedIcon sx={{ fontSize: 48, color: '#8892b0' }} />
                      </Box>
                    )}
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1rem' }}>{room.name}</Typography>
                        <Chip label={getRoomTypeLabel(room.type)} size="small" color={getRoomTypeColor(room.type)} sx={{ fontSize: '0.65rem' }} />
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                        <PeopleIcon sx={{ fontSize: 14, color: '#8892b0' }} />
                        <Typography variant="caption" sx={{ color: '#8892b0' }}>Capacity: {room.capacity} guests</Typography>
                      </Box>

                      <Box sx={{ mt: 1.5 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#e94560', mb: 0.5 }}>
                          From GH₵{minPrice} / year
                        </Typography>
                        <Grid container spacing={1}>
                          {price1 > 0 && (
                            <Grid item>
                              <Chip label={`1 in room: GH₵${price1}`} size="small" variant="outlined" sx={{ fontSize: '0.65rem' }} />
                            </Grid>
                          )}
                          {price2 > 0 && (
                            <Grid item>
                              <Chip label={`2 in room: GH₵${price2}`} size="small" variant="outlined" sx={{ fontSize: '0.65rem' }} />
                            </Grid>
                          )}
                          {price3 > 0 && (
                            <Grid item>
                              <Chip label={`3 in room: GH₵${price3}`} size="small" variant="outlined" sx={{ fontSize: '0.65rem' }} />
                            </Grid>
                          )}
                        </Grid>
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1.5 }}>
                        <CheckCircleIcon sx={{ fontSize: 14, color: room.available > 0 ? '#4caf50' : '#e94560' }} />
                        <Typography variant="caption" sx={{ color: room.available > 0 ? '#4caf50' : '#e94560' }}>
                          {room.available > 0 ? `${room.available} rooms available` : 'Fully Booked'}
                        </Typography>
                      </Box>
                      {room.amenities && room.amenities.length > 0 && (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
                          {room.amenities.slice(0, 3).map((a, i) => (
                            <Chip key={i} label={a} size="small" sx={{ bgcolor: '#f0f2f5', fontSize: '0.6rem' }} />
                          ))}
                        </Box>
                      )}
                      {room.available > 0 && (user?.role === 'student' || user?.role === 'admin' || user?.role === 'owner') && (
                        <Button
                          fullWidth
                          variant="contained"
                          size="small"
                          sx={{ mt: 2, bgcolor: '#e94560', borderRadius: 50, '&:hover': { bgcolor: '#c73652' } }}
                          onClick={() => handleBookNow(room)}
                        >
                          Book This Room
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </Grid>
              );
            })}
          </Grid>
        )}

        {/* Hostel Images */}
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
          Hostel Images
        </Typography>

        <Box sx={{ mb: 3 }}>
          {user && (user.role === 'owner' || user.role === 'admin') && (
            <Box sx={{ mb: 2 }}>
              <Button
                variant="outlined"
                component="label"
                startIcon={<AddPhotoIcon />}
                disabled={uploadingImages}
                sx={{
                  borderRadius: 50,
                  borderColor: '#e94560',
                  color: '#e94560',
                  '&:hover': { bgcolor: 'rgba(233,69,96,0.05)', borderColor: '#c73652' }
                }}
              >
                {uploadingImages ? 'Uploading...' : 'Add More Images'}
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  hidden
                  onChange={handleImageUpload}
                />
              </Button>
              {uploadError && (
                <Typography variant="caption" sx={{ color: '#e94560', ml: 2 }}>
                  {uploadError}
                </Typography>
              )}
            </Box>
          )}

          {hostel.images && hostel.images.length > 0 ? (
            <ImageList cols={isMobile ? 2 : 3} rowHeight={180} gap={12} sx={{ borderRadius: 3, overflow: 'hidden' }}>
              {hostel.images.map((image, index) => (
                <ImageListItem
                  key={index}
                  onClick={() => handleImageClick(index)}
                  sx={{
                    cursor: 'pointer',
                    overflow: 'hidden',
                    borderRadius: 2,
                    transition: 'transform 0.3s ease',
                    '&:hover': {
                      transform: 'scale(1.05)',
                      zIndex: 1,
                      boxShadow: '0 8px 30px rgba(0,0,0,0.2)'
                    }
                  }}
                >
                  <img
                    src={resolveImageUrl(image)}
                    alt={`${hostel.name} ${index + 1}`}
                    style={{ width: '100%', height: 180, objectFit: 'cover' }}
                    loading="lazy"
                    onError={(e) => {
                      e.target.src = 'https://placehold.co/600x400/e94560/white?text=No+Image';
                    }}
                  />
                </ImageListItem>
              ))}
            </ImageList>
          ) : (
            <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
              <Typography sx={{ color: '#8892b0' }}>No images available for this hostel</Typography>
            </Paper>
          )}
        </Box>

        {/* About Section */}
        <Paper sx={{ p: 3, borderRadius: 3, mt: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>About this place</Typography>
          <Typography variant="body1" sx={{ color: '#6b7a8f', lineHeight: 1.8 }}>{hostel.description || 'No description available'}</Typography>
        </Paper>

        {/* Amenities Section */}
        {hostel.amenities && hostel.amenities.length > 0 && (
          <Paper sx={{ p: 3, borderRadius: 3, mt: 3 }}>
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>What this place offers</Typography>
            <Grid container spacing={2}>
              {hostel.amenities.map((amenity, index) => (
                <Grid item xs={4} sm={3} key={index}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    {getAmenityIcon(amenity)}
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>{amenity}</Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </Paper>
        )}

        {/* Location Section */}
        <Paper sx={{ p: 3, borderRadius: 3, mt: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>Location</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <LocationOnIcon sx={{ color: '#e94560' }} />
            <Typography variant="body2" sx={{ fontWeight: 500 }}>{hostel.address}, {hostel.city}, {hostel.state || 'Ghana'}</Typography>
          </Box>
          {hostel.zip_code && <Typography variant="body2" sx={{ color: '#8892b0', mt: 0.5 }}>Zip Code: {hostel.zip_code}</Typography>}
        </Paper>

        {/* Reviews Section */}
        <Paper sx={{ p: 3, borderRadius: 3, mt: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            ⭐ Reviews & Ratings
          </Typography>
          <Reviews hostelId={id} />
        </Paper>

        <Box sx={{ mt: 3, textAlign: 'center' }}>
          <Button
            variant="outlined"
            onClick={() => navigate('/')}
            sx={{
              borderRadius: 50,
              px: 4,
              borderColor: '#e94560',
              color: '#e94560',
              '&:hover': {
                bgcolor: 'rgba(233,69,96,0.05)',
                borderColor: '#c73652'
              }
            }}
          >
            Back to Home
          </Button>
        </Box>
      </Container>

      {/* ✅ BOOKING DIALOG */}
      <Dialog
        open={bookingDialog}
        onClose={() => {
          setBookingDialog(false);
          resetBookingState();
        }}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: { xs: 0, sm: 4 },
            margin: { xs: 0, sm: 2 },
            maxHeight: '90vh',
            position: 'fixed',
            bottom: { xs: 0, sm: 'auto' },
            width: '100%'
          }
        }}
      >
        <DialogTitle sx={{ color: '#1a1a2e', fontWeight: 700 }}>
          Book {hostel?.name}
        </DialogTitle>

        <DialogContent>
          {bookingError && <Alert severity="error" sx={{ mb: 2 }}>{bookingError}</Alert>}
          {bookingSuccess && <Alert severity="success" sx={{ mb: 2 }}>{bookingSuccess}</Alert>}

          <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="body2" sx={{ color: '#8892b0' }}>
                Selected Price: <strong style={{ color: '#e94560' }}>GH₵{selectedPrice}</strong> / year
              </Typography>
              <Chip
                label={hostel?.available !== false ? "Available" : "Unavailable"}
                color={hostel?.available !== false ? "success" : "error"}
                size="small"
              />
            </Box>

            <TextField
              label="Phone Number"
              type="tel"
              fullWidth
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="0244123456"
              helperText="Enter your phone number for booking confirmation"
              required
            />

            {/* Room Type Selector Section */}
            <Box sx={{ mt: 2 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                Select Room Type
              </Typography>

              {rooms.length === 0 ? (
                <Alert severity="info">
                  No rooms have been added to this hostel yet.
                </Alert>
              ) : (
                <Grid container spacing={2}>
                  {['1 in a room', '2 in a room', '3 in a room'].map((type) => {
                    // ✅ Guarded: rooms[0] may be undefined
                    const price = getRoomPrice(type, rooms[0]);
                    const disabled = price <= 0;
                    return (
                      <Grid item xs={12} sm={4} key={type}>
                        <Card
                          onClick={() => {
                            if (disabled) return;
                            setRoomType(type);
                            setSelectedPrice(price);
                            if (rooms[0]) setSelectedRoomId(rooms[0].id);
                          }}
                          sx={{
                            cursor: disabled ? 'not-allowed' : 'pointer',
                            opacity: disabled ? 0.5 : 1,
                            border: roomType === type ? '2px solid #e94560' : '1px solid #ddd',
                            borderRadius: 2,
                            p: 2,
                            textAlign: 'center',
                            transition: 'all 0.3s ease',
                            bgcolor: roomType === type ? 'rgba(233,69,96,0.05)' : 'white',
                            '&:hover': disabled ? {} : {
                              borderColor: '#e94560',
                              transform: 'scale(1.02)'
                            }
                          }}
                        >
                          <Typography variant="h5" sx={{ fontWeight: 700, color: '#e94560' }}>
                            {type === '1 in a room' ? '🛏️' : type === '2 in a room' ? '🛏️🛏️' : '🛏️🛏️🛏️'}
                          </Typography>
                          <Typography variant="caption" sx={{ fontWeight: 600 }}>
                            {type}
                          </Typography>
                          <Typography variant="h6" sx={{ color: '#e94560', fontWeight: 700 }}>
                            {disabled ? 'N/A' : `GH₵${price} / year`}
                          </Typography>
                          {roomType === type && !disabled && (
                            <Typography variant="caption" sx={{ color: '#e94560', display: 'block' }}>
                              Selected
                            </Typography>
                          )}
                        </Card>
                      </Grid>
                    );
                  })}
                </Grid>
              )}
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 3, pt: 0 }}>
          <Button
            onClick={() => {
              setBookingDialog(false);
              resetBookingState();
            }}
            sx={{ color: '#8892b0' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleConfirmBooking}
            disabled={bookingLoading || !phoneNumber || !roomType || rooms.length === 0}
            sx={{
              background: 'linear-gradient(135deg, #e94560, #c73652)',
              borderRadius: 50,
              px: 4,
              fontWeight: 600,
              '&:hover': { background: 'linear-gradient(135deg, #c73652, #a82842)' }
            }}
          >
            {bookingLoading ? 'Processing...' : 'Confirm Booking'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Image Gallery */}
      {hostel.images && hostel.images.length > 0 && (
        <ImageGallery
          images={hostel.images.map(resolveImageUrl)}
          open={galleryOpen}
          onClose={() => setGalleryOpen(false)}
          hostelName={hostel.name}
          initialIndex={selectedImageIndex}
        />
      )}
    </Box>
  );
}

export default HostelDetails;