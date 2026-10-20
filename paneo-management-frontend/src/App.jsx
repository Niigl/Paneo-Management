import { Routes, Route, Navigate } from 'react-router-dom'
import Login from '../src/Pages/Login/Login'
import AuthCallback from '../src/Auth/AuthCallBack'
import Dashboard from '../src/Pages/Dashboard/Dashboard'
import RequireAuth from '../src/Auth/RequireAuth'
import './App.css'

function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route
                path="/"
                element={
                    <RequireAuth>
                        <Dashboard />
                    </RequireAuth>
                }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}

export default App