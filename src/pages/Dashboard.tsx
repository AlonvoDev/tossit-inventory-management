import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Button,
  Container,
  Box,
  Tab,
  Tabs,
  Typography,

  Chip,
  Stack,
} from '@mui/material';
import {

  LocalBar as BarIcon,
  Kitchen as KitchenIcon,
  DeleteOutline as DiscardedIcon,
  ExpandMore as ExpandIcon,
} from '@mui/icons-material';
// UnifiedNavigation is already rendered in App.tsx
import ShiftButton from '../components/ShiftButton';
import ItemsList from '../components/ItemsList';
import ChecklistKits from '../components/inventory/ChecklistKits';
import FloatingActionButton from '../components/FloatingActionButton';
import type { Department } from '../domain/contracts';
import { departmentLabel, operableDepartments, ROLE_LABELS, toAppRole } from '../app/access';
import { startDiscardScheduler, stopDiscardScheduler } from '../services/discardScheduler';

const VISUALLY_HIDDEN = { position: 'absolute', width: '1px', height: '1px', m: '-1px', p: 0, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as const;

const Dashboard: React.FC = () => {
  const { profile, role, isOffline } = useAuth();
  const navigate = useNavigate();
  // Only departments this account may read: admin both, manager/staff their own (C1b rules).
  const departments = useMemo(() => operableDepartments(role, profile?.department), [role, profile?.department]);
  const [activeTab, setActiveTab] = useState<Department | 'discarded'>(departments[0] ?? 'discarded');
  useEffect(() => {
    if (activeTab !== 'discarded' && !departments.includes(activeTab)) setActiveTab(departments[0] ?? 'discarded');
  }, [departments, activeTab]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  // Phones: checklist kits sit behind one compact button, so the list starts higher.
  const [showKits, setShowKits] = useState(false);
  
  
  
  // Start discard scheduler when component mounts
  useEffect(() => {
    if (profile?.businessId) {
      console.log('Starting discard scheduler for business:', profile.businessId);
      startDiscardScheduler(profile.businessId);
      
      return () => {
        console.log('Stopping discard scheduler');
        stopDiscardScheduler();
      };
    }
  }, [profile?.businessId]);
  

  
  const handleItemAdded = () => {
    // Trigger a refresh of the items list
    console.log('handleItemAdded called - refreshing items list');
    setRefreshTrigger(prev => {
      const newValue = prev + 1;
      console.log('refreshTrigger updated from', prev, 'to', newValue);
      return newValue;
    });
  };
  
  const handleItemUpdated = () => {
    // Trigger a refresh of all tabs when an item is updated (e.g., marked as discarded)
    console.log('handleItemUpdated called - refreshing all tabs');
    setRefreshTrigger(prev => {
      const newValue = prev + 1;
      console.log('refreshTrigger updated from', prev, 'to', newValue);
      return newValue;
    });
  };
  
  // If no user profile, show loading or error
  if (!profile) {
    return (
      <div className="loading-container">
        <h2>טוען נתוני משתמש...</h2>
        <p>אם המסך נתקע, יתכן שיש בעיה בחיבור לשרת.</p>
        <button 
          onClick={() => navigate('/login')}
          className="error-button"
        >
          חזרה למסך הכניסה
        </button>
      </div>
    );
  }

  const roleLabel = toAppRole(profile.role) ? ROLE_LABELS[toAppRole(profile.role)!] : 'עובד';
  const ownDepartment = profile.role !== 'admin' ? departmentLabel(profile.department) : null;

  return (
    // V1: flat page — no enclosing card; on phones the opening bar is fixed at the bottom, so leave room for it.
    <Container maxWidth="lg" disableGutters sx={{ py: { xs: 0.5, sm: 2 }, px: { xs: 0, sm: 1 }, pb: { xs: 11, md: 2 } }}>
      {/* Compact identity + shift row (was a large greeting banner) */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          flexWrap: 'wrap',
          mb: 0.5,
          // Shift time beside the button instead of under it (on two short lines if needed); other messages go below.
          '& .shift-button-container': { flex: '1 1 200px', flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', columnGap: 1 },
          '& .shift-info, & .error-message': { flex: '1 1 100%', textAlign: 'end' },
          '& .shift-info[role="status"]': { flex: '1 1 84px' },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h1" sx={{ fontWeight: 700, fontSize: { xs: '1.1rem', sm: '1.25rem' }, overflowWrap: 'anywhere' }}>
            {profile.fullName}
          </Typography>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip label={roleLabel} size="small" color="primary" variant="outlined" sx={{ fontWeight: 600 }} />
            {ownDepartment && <Chip label={ownDepartment} size="small" variant="outlined" />}
            {isOffline && <Chip label="אין חיבור" size="small" color="warning" sx={{ fontWeight: 600 }} />}
          </Stack>
        </Box>
        <ShiftButton />
      </Box>

      <Box>
        {/* One toolbar: views, checklist kits and (from md) the opening button; on phones that button is the fixed bottom bar. */}
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, borderBottom: 1, borderColor: 'divider' }}>
          <Tabs
            value={activeTab}
            onChange={(_, newValue) => setActiveTab(newValue)}
            variant="scrollable"
            scrollButtons={false}
            aria-label="תצוגת מלאי"
            sx={{
              flex: '1 1 0',
              minWidth: 0,
              minHeight: 48,
              '& .MuiTab-root': { minHeight: 48, fontWeight: 600, fontSize: '0.95rem', px: { xs: 1.5, sm: 2 } },
            }}
          >
            {departments.map(d => (
              <Tab
                key={d}
                value={d}
                label={departmentLabel(d)}
                icon={d === 'bar' ? <BarIcon fontSize="small" /> : <KitchenIcon fontSize="small" />}
                iconPosition="start"
              />
            ))}
            <Tab value="discarded" label="נזרקו" icon={<DiscardedIcon fontSize="small" />} iconPosition="start" />
          </Tabs>
          {activeTab !== 'discarded' && (
            <>
              <Button
                onClick={() => setShowKits(open => !open)}
                aria-expanded={showKits}
                aria-controls="dashboard-kits"
                endIcon={<ExpandIcon sx={{ transform: showKits ? 'rotate(180deg)' : 'none' }} />}
                sx={{ display: { md: 'none' }, minHeight: 44, px: 1, flexShrink: 0, fontWeight: 600 }}
              >
                קיטים
              </Button>
              {/* Stays mounted while collapsed: it owns the kit dialogs. */}
              <Box
                id="dashboard-kits"
                sx={{ display: { xs: showKits ? 'block' : 'none', md: 'block' }, flexBasis: { xs: '100%', md: 'auto' }, '& > div': { my: { xs: 0.5, md: 0 } } }}
              >
                <ChecklistKits department={activeTab} />
              </Box>
              <FloatingActionButton variant="responsive" department={activeTab} onItemAdded={handleItemAdded} />
            </>
          )}
        </Box>

        <Box sx={{ pt: 1 }}>
          {activeTab === 'discarded' ? (
            <>
              <Typography component="h2" sx={{ fontWeight: 700, fontSize: '1.1rem', mb: 1.5 }}>
                פריטים שנזרקו
              </Typography>
              <ItemsList showDiscardedOnly={true} refreshTrigger={refreshTrigger} isOffline={isOffline} onItemUpdated={handleItemUpdated} />
            </>
          ) : (
            <>
              {/* The selected tab already names the department on screen; the heading stays for screen readers. */}
              <Typography component="h2" sx={VISUALLY_HIDDEN}>
                מלאי {departmentLabel(activeTab)}
              </Typography>
              <ItemsList areaFilter={activeTab} refreshTrigger={refreshTrigger} isOffline={isOffline} onItemUpdated={handleItemUpdated} />
            </>
          )}
        </Box>
      </Box>
    </Container>
  );
};

export default Dashboard; 