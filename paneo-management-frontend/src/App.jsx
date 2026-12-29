import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './Pages/Login/Login'
import Dashboard from './Pages/Dashboard/Dashboard'
import UserManagement from './Pages/UserManagement/UserManagement'
import DeviceManagement from "./Pages/DeviceManagement/DeviceManagement"
import DeviceManage from "./Pages/DeviceManage/DeviceManage";
import FileExplorer from './Pages/FileExplorer/FileExplorer'
import Layout from './Layout/Layout'
import RequireAuth from './Auth/RequireAuth'
import Worker from './Pages/Worker/Worker';
import Schedules from './Pages/Schedules/Schedules';
import System from './Pages/System/System';
import Vault from './Pages/Vault/Vault';
import Profile from './Pages/Profile/Profile';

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
                <Route path="devices" element={<DeviceManagement />} />
                <Route path="devices/:id" element={<DeviceManage />} />
                <Route path="files" element={<FileExplorer />} />
                <Route path="workers" element={<Worker />} />
                <Route path="schedules" element={<Schedules />} />
                <Route path="system" element={<System />} />
                <Route path="vault" element={<Vault />} />
                <Route path="profile" element={<Profile />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    )
}

export default App
