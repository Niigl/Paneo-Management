import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { finishLogin } from "../Auth/auth";

export default function AuthCallback() {
    const navigate = useNavigate();
    useEffect(() => {
        finishLogin().then(() => navigate("/")).catch(() => navigate("/login"));
    }, []);
    return <p>Signing in...</p>;
}