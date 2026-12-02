// frontend/src/OwnerProfile.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box, Typography, Avatar, Paper, Grid, Chip, Button,
  CircularProgress, Divider
} from '@mui/material';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import HotelIcon from '@mui/icons-material/Hotel';
import StarIcon from '@mui/icons-material/Star';
import VerifiedIcon from '@mui/icons-material/Verified';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default function OwnerProfile() {
  const { ownerId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchOwnerData();
  }, [ownerId]);

  const fetchOwnerData = async () => {
    try {
      setLoading(true);
      setError('');

      const [hostelsRes, statsRes] = await Promise.all([
        fetch(`${API_URL}/api/owners/${ownerId}/hostels`),
        fetch(`${API_URL}/api/owners/${ownerId}/stats`)
      ]);

      if (!hostelsRes.ok) {
        throw new Error('Owner not found');
      }

      const hostelsData = await hostelsRes.json();
      const statsData = await statsRes.json();

      setData(hostelsData);
      setStats(statsData);
    } catch (err) {
      console.error('Error loading owner profile:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getImageUrl = (hostel) => {
    if (hostel.images && hostel.images.length > 0) {
      const img = hostel.images[0];
      if (img.startsWith('http')) return img;
      if (img.startsWith('/uploads')) return `${API_URL}${img}`;
      return img;
    }
    return null;
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress sx={{ color: '#e94560' }} />
      </Box>
    );
  }

  if (error || !data?.owner) {
    return (
      <Box sx={{ textAlign: 'center', py: 10, px: 2 }}>
        <HotelIcon sx={{ fontSize: 80, color: '#ddd', mb: 2 }} />
        <Typography variant="h5" sx={{ mb: 2 }}>{error || 'Owner not found'}</Typography>
        <Button
          variant="contained"
          onClick={() => navigate('/')}
          startIcon={<ArrowBackIcon />}
          sx={{ bgcolor: '#e94560', '&:hover': { bgcolor: '#c73652' } }}
        >
          Back to Home
        </Button>
      </Box>
    );
  }

  const { owner, hostels } = data;

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#fafbfc', py: 4 }}>
      <Box sx={{ maxWidth: 1200, mx: 'auto', px: { xs: 2, md: 4 } }}>
        {/* Back Button */}
        <Button
          onClick={() => navigate(-1)}
          startIcon={<ArrowBackIcon />}
          sx={{ mb: 3, color: '#e94560', textTransform: 'none', fontWeight: 600 }}
        >
          Back
        </Button>

        {/* Owner Header Card */}
        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: 4,
            background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
            color: 'white',
            mb: 4,
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
            <Avatar
              sx={{
                width: { xs: 70, md: 90 },
                height: { xs: 70, md: 90 },
                bgcolor: '#e94560',
                fontSize: { xs: '1.8rem', md: '2.2rem' },
                fontWeight: 700,
                border: '3px solid rgba(255,255,255,0.2)'
              }}
            >
              {owner.full_name.charAt(0).toUpperCase()}
            </Avatar>

            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h4" sx={{ fontWeight: 700, fontSize: { xs: '1.5rem', md: '2rem' } }}>
                  {owner.full_name}
                </Typography>
                <VerifiedIcon sx={{ color: '#4caf50', fontSize: 28 }} />
              </Box>
              <Typography variant="body2" sx={{ color: '#8892b0', mt: 0.5 }}>
                Verified Hostel Owner • Member since {new Date(owner.created_at).getFullYear()}
              </Typography>

              {/* Stats */}
              {stats && (
                <Box sx={{ display: 'flex', gap: 3, mt: 2, flexWrap: 'wrap' }}>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#e94560' }}>
                      {stats.totalHostels}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#8892b0' }}>
                      {stats.totalHostels === 1 ? 'Property' : 'Properties'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#e94560' }}>
                      {stats.averageRating || 'N/A'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#8892b0' }}>
                      Avg Rating
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#e94560' }}>
                      {stats.totalReviews}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#8892b0' }}>
                      Reviews
                    </Typography>
                  </Box>
                </Box>
              )}
            </Box>
          </Box>

          {/* Contact Info */}
          <Divider sx={{ my: 3, borderColor: 'rgba(255,255,255,0.1)' }} />
          <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
            {owner.phone && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <PhoneIcon sx={{ fontSize: 18, color: '#e94560' }} />
                <Typography variant="body2" sx={{ color: '#ccd6f6' }}>
                  {owner.phone}
                </Typography>
              </Box>
            )}
            {owner.email && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <EmailIcon sx={{ fontSize: 18, color: '#e94560' }} />
                <Typography variant="body2" sx={{ color: '#ccd6f6' }}>
                  {owner.email}
                </Typography>
              </Box>
            )}
          </Box>
        </Paper>

        {/* Hostels List */}
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 3, color: '#1a1a2e' }}>
          Properties by {owner.full_name.split(' ')[0]} ({hostels.length})
        </Typography>

        {hostels.length === 0 ? (
          <Paper sx={{ p: 6, textAlign: 'center', borderRadius: 3 }}>
            <HotelIcon sx={{ fontSize: 60, color: '#ddd', mb: 2 }} />
            <Typography color="text.secondary">No properties listed yet.</Typography>
          </Paper>
        ) : (
          <Grid container spacing={3}>
            {hostels.map((hostel) => (
              <Grid item xs={12} sm={6} md={4} key={hostel.id}>
                <Paper
                  elevation={0}
                  sx={{
                    borderRadius: 3,
                    overflow: 'hidden',
                    border: '1px solid #e5e7eb',
                    cursor: 'pointer',
                    transition: 'all 0.3s',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: '0 12px 32px rgba(0,0,0,0.1)',
                      borderColor: '#e94560'
                    }
                  }}
                  onClick={() => navigate(`/hostel/${hostel.id}`)}
                >
                  <Box
                    sx={{
                      height: 180,
                      bgcolor: '#f0f2f5',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative'
                    }}
                  >
                    {getImageUrl(hostel) ? (
                      <img
                        src={getImageUrl(hostel)}
                        alt={hostel.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <HotelIcon sx={{ fontSize: 48, color: '#ccc' }} />
                    )}
                    {hostel.is_premium && (
                      <Chip
                        label={hostel.premium_tier === 'vip' ? 'VIP' : 'Premium'}
                        size="small"
                        sx={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          bgcolor: hostel.premium_tier === 'vip' ? '#ffd700' : '#e94560',
                          color: hostel.premium_tier === 'vip' ? '#1a1a2e' : 'white',
                          fontWeight: 700,
                          fontSize: '0.65rem'
                        }}
                      />
                    )}
                    {!hostel.available && (
                      <Chip
                        label="Unavailable"
                        size="small"
                        sx={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          bgcolor: 'rgba(0,0,0,0.7)',
                          color: 'white',
                          fontWeight: 600,
                          fontSize: '0.65rem'
                        }}
                      />
                    )}
                  </Box>
                  <Box sx={{ p: 2, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                        {hostel.name}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
                        <LocationOnIcon sx={{ fontSize: 14, color: '#8892b0' }} />
                        <Typography variant="caption" color="text.secondary">
                          {hostel.city}
                        </Typography>
                      </Box>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.3 }}>
                        <StarIcon sx={{ fontSize: 16, color: '#ffd700' }} />
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {hostel.rating || 'New'}
                        </Typography>
                        {hostel.review_count > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            ({hostel.review_count})
                          </Typography>
                        )}
                      </Box>
                      <Typography variant="subtitle2" sx={{ color: '#e94560', fontWeight: 700 }}>
                        GH₵{Math.round(hostel.price_per_year)}/yr
                      </Typography>
                    </Box>
                  </Box>
                </Paper>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>
    </Box>
  );
}