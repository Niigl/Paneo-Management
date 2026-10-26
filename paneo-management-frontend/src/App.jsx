import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './Pages/Login/Login'
import Dashboard from './Pages/Dashboard/Dashboard'
import UserManagement from './Pages/UserManagement/UserManagement'
import Layout from './Layout/Layout'
import RequireAuth from './Auth/RequireAuth'

function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            {/* All logged-in pages share the layout (navigation) */}
            <Route
                element={
                    <RequireAuth>
                        <Layout />
                    </RequireAuth>
                }
            >
                <Route index element={<Dashboard />} />
                <Route path="users" element={<UserManagement />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}

export default App
