import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { loginLocal, loginWith } from "../../Auth/auth";

export default function Login() {
    const [user, setUser] = useState("");
    const [pass, setPass] = useState("");
    const [error, setError] = useState(null);
    const navigate = useNavigate();

    async function submit(e) {
        e.preventDefault();
        try {
            await loginLocal(user, pass);
            navigate("/");
        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <>
            <form onSubmit={submit}>
                <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Username" />
                <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Password" />
                <button>Sign in</button>
                {error && <p>{error}</p>}
            </form>
            <button onClick={() => loginWith("entra")}>Sign in with Microsoft</button>
            <button onClick={() => loginWith("keycloak")}>Sign in with Keycloak</button>
        </>
    );
}