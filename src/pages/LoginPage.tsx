import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { signIn, signInWithGoogle } from '../api/authAPI';
import { Alert, Button } from '@mui/material';
import { ShiftFilm } from '../components/ui/ShiftFilm';
import { ShiftHeader } from '../components/ui/ShiftBrand';
import './login.css';
import { AccessibilityMenu } from '../features/appearance/AccessibilityMenu';

import { demoOrigin } from '../app/demoOrigin';

const demo = demoOrigin(import.meta.env.VITE_PORTFOLIO_DEMO_URL, window.location.origin);

const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useEmulators, setUseEmulators] = useState(false);
  
  // Check if emulators are enabled
  useEffect(() => {
    const savedSetting = localStorage.getItem('useFirebaseEmulators') === 'true';
    setUseEmulators(savedSetting);
  }, []);
  
  // Toggle emulator setting
  const toggleEmulators = () => {
    const newSetting = !useEmulators;
    localStorage.setItem('useFirebaseEmulators', newSetting ? 'true' : 'false');
    setUseEmulators(newSetting);
    // Reload to apply new setting
    window.location.reload();
  };
  
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!email || !password) {
      setError('אנא הזן גם דוא"ל וגם סיסמה');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      // The auth observer redirects once the profile is resolved (see routes PublicOnly).
      await signIn(email, password);
    } catch (error: unknown) {
      console.error('Login error:', error);
      
      // Type-safe error handling
      const firebaseError = error as { code?: string; message?: string };
      
      // Improved error handling
      if (firebaseError?.code === 'auth/network-request-failed') {
        if (window.location.hostname === 'localhost') {
          setError('שגיאת רשת. ייתכן שהאמולטור לא פועל או שלא הותקן Java. נסה להשתמש בחיבור רגיל.');
        } else {
          setError('שגיאת רשת. בדוק את חיבור האינטרנט ונסה שוב.');
        }
      } else if (firebaseError?.code === 'auth/invalid-credential' || firebaseError?.code === 'auth/wrong-password') {
        setError('שם משתמש או סיסמה שגויים');
      } else if (firebaseError?.code === 'auth/user-not-found') {
        setError('חשבון לא נמצא. בדוק את כתובת הדוא"ל או פנה למנהל העסק');
      } else if (firebaseError?.code === 'auth/too-many-requests') {
        setError('יותר מדי ניסיונות התחברות כושלים. נסה שוב מאוחר יותר');
      } else {
        setError(firebaseError?.message || 'ההתחברות נכשלה. אנא נסה שוב.');
      }
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      await signInWithGoogle();
    } catch (error: unknown) {
      console.error('Google login error:', error);
      
      // Type-safe error handling
      const firebaseError = error as { code?: string; message?: string };
      
      // Improved error handling
      if (firebaseError?.code === 'auth/network-request-failed') {
        if (window.location.hostname === 'localhost') {
          setError('שגיאת רשת. ייתכן שהאמולטור לא פועל או שלא הותקן Java.');
        } else {
          setError('שגיאת רשת. בדוק את חיבור האינטרנט ונסה שוב.');
        }
      } else if (firebaseError?.code === 'auth/popup-closed-by-user') {
        setError('החלון נסגר לפני סיום ההתחברות. אנא נסה שוב.');
      } else {
        setError(firebaseError?.message || 'ההתחברות עם גוגל נכשלה. אנא נסה שוב.');
      }
    } finally {
      setIsLoading(false);
    }
  };
  
  const isLocalhost = window.location.hostname === 'localhost' || 
                      window.location.hostname === '127.0.0.1';
  
  return (
    <div className="shift-frame login-page" dir="rtl">
      <ShiftHeader><AccessibilityMenu /></ShiftHeader>
      <div className="shift-intro">
        <h1>כניסה למשמרת</h1>
        <p>בדיקת תוקף, רישום פחת והעברת חריגות למנהל.</p>
        <ShiftFilm />
        {demo && (
          <Button component="a" href={demo} referrerPolicy="no-referrer" variant="outlined"
            fullWidth sx={{ mb: 2 }}>
            התנסות ללא הרשמה · נתוני דוגמה
          </Button>
        )}
        {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
        <form onSubmit={handleEmailLogin}>
          <label htmlFor="email">דוא"ל</label>
          <input type="email" id="email" autoComplete="username" value={email}
            onChange={e => setEmail(e.target.value)} disabled={isLoading} dir="ltr" />
          <label htmlFor="password">סיסמה</label>
          <input type="password" id="password" autoComplete="current-password" value={password}
            onChange={e => setPassword(e.target.value)} disabled={isLoading} dir="ltr" />
          <Button type="submit" variant="contained" disabled={isLoading}>
            {isLoading ? 'מתחבר...' : 'התחבר'}
          </Button>
          <Button type="button" variant="outlined" onClick={handleGoogleLogin} disabled={isLoading}>
            התחבר עם גוגל
          </Button>
        </form>
        <div className="login-help">אין לך חשבון? <Link to="/register">איך מקבלים גישה?</Link></div>
        {isLocalhost && (
          <label className="shift-note">
            <input type="checkbox" id="emulator-toggle" checked={useEmulators} onChange={toggleEmulators} />
            {useEmulators ? 'השתמש באמולטור (פעיל)' : 'השתמש באמולטור (כבוי)'}
          </label>
        )}
      </div>
    </div>
  );
};

export default LoginPage;
