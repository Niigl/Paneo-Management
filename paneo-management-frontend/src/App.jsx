import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { getToken, logout } from '../src/Auth/Auth';
import Login from '../src/Pages/Login/Login';
import AuthCallback from '../src/Auth/AuthCallback';
import './App.css'

// Schützt Seiten: ohne gültiges Token geht es zu /login
function RequireAuth({ children }) {
    const [state, setState] = useState('loading') // loading | ok | no
    const location = useLocation()

    useEffect(() => {
        getToken().then((t) => setState(t ? 'ok' : 'no'))
    }, [])

    if (state === 'loading') return <p>Laden...</p>
    if (state === 'no')
        return <Navigate to="/login" replace state={{ from: location }} />
    return children
}

function Home() {
    const [count, setCount] = useState(0)

    return (
        <section id="center">
            <h1>Du bist angemeldet</h1>
            <button type="button" className="counter" onClick={() => setCount((c) => c + 1)}>
                Count is {count}
            </button>
            <button type="button" onClick={logout}>Abmelden</button>
        </section>
    )
}

function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route
                path="/"
                element={
                    <RequireAuth>
                        <Home />
                    </RequireAuth>
                }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}

export default App