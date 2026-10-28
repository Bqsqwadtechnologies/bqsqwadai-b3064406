import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createFileRoute, Link } from "@tanstack/react-router";
import { updateProfile, updatePassword, sendPasswordResetEmail } from "firebase/auth";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Layout, PageHeader } from "@/components/Layout";
import { LogoMark } from "@/components/Logo";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/auth-context";
import { formatAiAge } from "@/lib/ai-birthday";
import { firebaseAuthErrorMessage, getBucket, getFirebaseAuth } from "@/lib/firebase";
import { updateMyProfile } from "@/lib/account.functions";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Profile — BQ Sqwad AI" },
      {
        name: "description",
        content: "Manage your BQ Sqwad AI account, permissions and memory settings.",
      },
      { property: "og:title", content: "Profile — BQ Sqwad AI" },
      { property: "og:description", content: "Account, permissions and memory settings." },
    ],
  }),
  component: Profile,
});

function Profile() {
  return (
    <Layout>
      <RequireAuth>
        <ProfileContent />
      </RequireAuth>
    </Layout>
  );
}

function ProfileContent() {
  const { user, profile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState("");
  const [memory, setMemory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFullName(profile?.fullName ?? "");
    setCountry(profile?.country ?? "");
    setMemory(profile?.memoryEnabled === true);
  }, [profile]);

  const created = profile?.createdAt ? new Date(profile.createdAt) : new Date();
  const aiAge = formatAiAge(Number.isNaN(created.getTime()) ? new Date() : created);

  const withToken = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("You are signed out.");
    return { current, idToken: await current.getIdToken() };
  };

  const save = async () => {
    setSaving(true);
    try {
      const { current, idToken } = await withToken();
      await updateMyProfile({
        data: { idToken, fullName: fullName.trim(), country: country.trim() },
      });
      if (fullName.trim()) await updateProfile(current, { displayName: fullName.trim() });
      await refreshProfile();
      toast.success("Profile updated.");
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleMemory = async (next: boolean) => {
    setMemory(next);
    try {
      const { idToken } = await withToken();
      await updateMyProfile({ data: { idToken, memoryEnabled: next } });
      await refreshProfile();
      toast.success(next ? "Memory enabled." : "Memory disabled.");
    } catch (error) {
      setMemory(!next);
      toast.error(firebaseAuthErrorMessage(error));
    }
  };

  const uploadPhoto = async (file: File) => {
    if (!user) return;
    const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedImageTypes.has(file.type.toLowerCase())) {
      toast.error("Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      const actualMb = (file.size / (1024 * 1024)).toFixed(1);
      toast.error(`This image is ${actualMb} MB; profile images must be under 5 MB. Please choose a smaller image.`);
      return;
    }
    setUploading(true);
    try {
      const storageRef = ref(getBucket(), `avatars/${user.uid}/profile/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const photoURL = await getDownloadURL(storageRef);
      const { current, idToken } = await withToken();
      await updateMyProfile({ data: { idToken, photoURL } });
      await updateProfile(current, { photoURL });
      await refreshProfile();
      toast.success("Profile photo updated.");
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setUploading(false);
    }
  };

  const changePassword = async () => {
    if (newPassword.length < 8) {
      toast.error("Use at least 8 characters.");
      return;
    }
    try {
      const { current } = await withToken();
      await updatePassword(current, newPassword);
      setNewPassword("");
      toast.success("Password changed.");
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    }
  };

  const resetPassword = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), user.email, {
        url: `${window.location.origin}/login`,
      });
      toast.success("Password reset email sent.");
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Profile"
        title="Your account"
        description="You are in control of what your AI knows."
      />
      <Section className="pt-12">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="panel flex flex-col items-center p-8 text-center">
            {profile?.profilePhoto ? (
              <img
                src={profile.profilePhoto}
                alt={`${profile.fullName || "Your"} profile photo`}
                className="size-24 rounded-full object-cover ring-2 ring-neon/40"
              />
            ) : (
              <LogoMark size="lg" className="animate-float" />
            )}
            <h2 className="mt-6 text-lg font-semibold">{profile?.fullName || "Your account"}</h2>
            <p className="text-sm text-muted-foreground">{profile?.email || user?.email}</p>
            <p className="mt-4 rounded-full border border-neon/40 px-3 py-1 text-xs text-neon">
              <span className="capitalize">{profile?.subscriptionPlan ?? "free"}</span> plan · AI is{" "}
              {aiAge}
            </p>
            <div className="mt-5 w-full rounded-xl border border-border/60 bg-background/40 p-3 text-left">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Your permanent User ID
              </p>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate text-sm text-neon">{profile?.userId ?? "—"}</code>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Copy your User ID"
                  disabled={!profile?.userId}
                  onClick={async () => {
                    if (!profile?.userId) return;
                    await navigator.clipboard.writeText(profile.userId);
                    toast.success("User ID copied.");
                  }}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Share this ID to receive credits, rewards and support. It never changes.
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadPhoto(file);
                e.target.value = "";
              }}
            />
            <Button
              variant="silver"
              size="lg"
              className="mt-6 w-full"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading && <Spinner className="mr-2 size-4 animate-pulse" />}
              {profile?.profilePhoto ? "Change photo" : "Upload photo"}
            </Button>
            <Button asChild variant="hero" size="lg" className="mt-6 w-full">
              <Link to="/pricing">Upgrade to Premium</Link>
            </Button>
          </div>

          <div className="space-y-6">
            <div className="panel space-y-5 p-7">
              <h2 className="text-xl font-black uppercase tracking-[0.15em] text-white/80">Account details</h2>
              <div className="space-y-2">
                <Label htmlFor="pname" className="text-base font-bold text-white">Display name</Label>
                <Input id="pname" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pcountry">Country</Label>
                <Input id="pcountry" value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pemail">Email</Label>
                <Input
                  id="pemail"
                  type="email"
                  value={profile?.email ?? user?.email ?? ""}
                  readOnly
                />
              </div>
              <Button variant="silver" size="lg" onClick={save} disabled={saving}>
                {saving && <Spinner className="mr-2 size-4 animate-pulse" />}
                Save changes
              </Button>
            </div>

            <div className="panel space-y-5 p-7">
              <h2 className="text-xl font-black uppercase tracking-[0.15em] text-white/80">Password</h2>
              <div className="space-y-2">
                <Label htmlFor="pnew">New password</Label>
                <Input
                  id="pnew"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button variant="silver" size="lg" onClick={changePassword}>
                  Change password
                </Button>
                <Button variant="ghost" size="lg" onClick={resetPassword}>
                  Email me a reset link
                </Button>
              </div>
            </div>

            <div className="panel p-7">
              <h2 className="text-xl font-black uppercase tracking-[0.15em] text-white/80">Permissions</h2>
              <div className="mt-4 divide-y divide-border">
                <div className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <p className="text-sm font-medium">Memory</p>
                    <p className="text-xs text-muted-foreground">
                      Let your AI remember useful details. Saved to your account.
                    </p>
                  </div>
                  <Switch checked={memory} onCheckedChange={toggleMemory} />
                </div>
                <p className="py-4 text-xs text-muted-foreground">
                  Live camera, location and calendar permissions are requested in-context the first
                  time you use those features.
                </p>
              </div>
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}
