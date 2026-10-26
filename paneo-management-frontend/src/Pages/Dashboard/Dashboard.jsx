import { useEffect, useState } from "react";
import { profileService } from "../../Services/profileService";
import { logout } from "../../Auth/Auth";

export default function ProfilePage() {
    const [profile, setProfile] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        profileService.me().then(setProfile).catch((e) => setError(e.message));
    }, []);

    if (error) return <p style={{ color: "crimson" }}>{error}</p>;
    if (!profile) return <p>Loading...</p>;

    return (
        <section>
            <h1>My profile</h1>
            <pre>{JSON.stringify(profile, null, 2)}</pre>
            <button type="button" onClick={logout}>Sign out</button>
        </section>
    );
}