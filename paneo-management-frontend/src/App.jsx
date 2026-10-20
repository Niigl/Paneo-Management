import { useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { logout } from '../src/Auth/Auth'
import { api } from '../src/API/Api'
import Login from '../src/Pages/Login/Login'
import AuthCallback from '../src/Auth/AuthCallBack'
import RequireAuth from '../src/Auth/RequireAuth'
import './App.css'

// Example protected page. Replace with your own pages.
function Home() {
    const [result, setResult] = useState(null)
    const [error, setError] = useState(null)

    async function testApi() {
        setError(null)
        try {
            // Change to a real endpoint of your API that has [Authorize]
            setResult(await api.get('/api/products'))
        } catch (err) {
            setError(err.message)
        }
    }

    return (
        <section id="center">
            <h1>You are signed in</h1>
            <button type="button" onClick={testApi}>Call API</button>
            <button type="button" onClick={logout}>Sign out</button>
            {error && <p style={{ color: 'crimson' }}>{error}</p>}
            {result && <pre>{JSON.stringify(result, null, 2)}</pre>}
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