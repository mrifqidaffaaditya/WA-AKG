"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "@/components/dashboard/session-provider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { User, Loader2, Camera, Trash2, CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";

interface ProfileData {
    name?: string;
    pushname?: string;
    status?: string;
    pictureUrl?: string;
}

export default function ProfilePage() {
    const t = useTranslations("profile");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();
    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [loading, setLoading] = useState(true);

    const [nameForm, setNameForm] = useState("");
    const [statusForm, setStatusForm] = useState("");

    const [updatingName, setUpdatingName] = useState(false);
    const [updatingStatus, setUpdatingStatus] = useState(false);
    const [updatingPic, setUpdatingPic] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (sessionId) {
            fetchProfile();
        }
    }, [sessionId]);

    const fetchProfile = async () => {
        if (!sessionId) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/profile/${sessionId}`);
            const data = await res.json();

            if (res.ok && data.data) {
                setProfile(data.data);
                setNameForm(data.data.name || data.data.pushname || "");
                setStatusForm(data.data.status || "");
            } else {
                toast.error(data.message || t("toastLoadError"));
            }
        } catch (error) {
            console.error("Fetch profile error:", error);
            toast.error(t("toastFetchError"));
        } finally {
            setLoading(false);
        }
    };

    const handleUpdateName = async () => {
        if (!sessionId) return;
        setUpdatingName(true);
        try {
            const res = await fetch(`/api/profile/${sessionId}/name`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: nameForm })
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(t("toastNameSuccess"));
                setProfile(prev => prev ? { ...prev, name: nameForm } : null);
            } else {
                toast.error(data.message || t("toastNameError"));
            }
        } catch (error) {
            console.error(error);
            toast.error(t("toastNameError"));
        } finally {
            setUpdatingName(false);
        }
    };

    const handleUpdateStatus = async () => {
        if (!sessionId) return;
        setUpdatingStatus(true);
        try {
            const res = await fetch(`/api/profile/${sessionId}/status`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: statusForm })
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(t("toastStatusSuccess"));
                setProfile(prev => prev ? { ...prev, status: statusForm } : null);
            } else {
                toast.error(data.message || t("toastStatusError"));
            }
        } catch (error) {
            console.error(error);
            toast.error(t("toastStatusError"));
        } finally {
            setUpdatingStatus(false);
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !sessionId) return;

        setUpdatingPic(true);
        const formData = new FormData();
        formData.append("image", file);

        try {
            const res = await fetch(`/api/profile/${sessionId}/picture`, {
                method: "PUT",
                body: formData
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(t("toastPicSuccess"));
                fetchProfile(); // Re-fetch to get the new picture URL
            } else {
                toast.error(data.message || t("toastPicUploadError"));
            }
        } catch (error) {
            console.error(error);
            toast.error(t("toastPicUploadError"));
        } finally {
            setUpdatingPic(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const handleRemovePicture = async () => {
        if (!sessionId) return;
        setUpdatingPic(true);
        try {
            const res = await fetch(`/api/profile/${sessionId}/picture`, {
                method: "DELETE"
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(t("toastPicRemoveSuccess"));
                setProfile(prev => prev ? { ...prev, pictureUrl: "" } : null);
            } else {
                toast.error(data.message || t("toastPicRemoveError"));
            }
        } catch (error) {
            console.error(error);
            toast.error(t("toastPicRemoveError"));
        } finally {
            setUpdatingPic(false);
        }
    };

    if (!sessionId) {
        return (
            <div className="mx-auto flex min-h-[50vh] max-w-4xl flex-col items-center justify-center gap-3 text-center">
                <span className="led led-idle" aria-hidden="true" />
                <h1 className="text-xl font-semibold tracking-tight">{t("noSessionTitle")}</h1>
                <p className="max-w-sm text-sm text-muted-foreground">{t("noSessionDescription")}</p>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl space-y-5">
            <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
            </div>

            {loading ? (
                <div className="grid gap-4 md:grid-cols-3" aria-busy="true">
                    <div className="h-72 rounded-lg border border-border bg-muted/40" />
                    <div className="h-72 rounded-lg border border-border bg-muted/40 md:col-span-2" />
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-3">
                    {/* Profile Picture */}
                    <section className="min-w-0 rounded-lg border border-border bg-card md:col-span-1">
                        <div className="border-b border-border px-3 py-2.5 sm:px-4">
                            <h2 className="text-sm font-medium">{t("pictureCardTitle")}</h2>
                        </div>
                        <div className="flex flex-col items-center gap-4 p-4">
                            <div className="relative">
                                <Avatar className="h-32 w-32 border border-border">
                                    <AvatarImage src={profile?.pictureUrl || ""} alt={t("pictureCardTitle")} className="object-cover" />
                                    <AvatarFallback className="bg-muted text-muted-foreground">
                                        <User className="h-12 w-12" aria-hidden="true" />
                                    </AvatarFallback>
                                </Avatar>
                                {updatingPic && (
                                    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-full bg-background/70">
                                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                    </div>
                                )}
                            </div>

                            <div className="flex w-full flex-col gap-2">
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    ref={fileInputRef}
                                    onChange={handleFileChange}
                                    aria-label={t("changePhoto")}
                                />
                                <Button
                                    variant="outline"
                                    className="h-11 w-full"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={updatingPic}
                                >
                                    <Camera className="h-4 w-4" aria-hidden="true" />
                                    {t("changePhoto")}
                                </Button>
                                {(profile?.pictureUrl && profile.pictureUrl !== "") && (
                                    <Button
                                        variant="ghost"
                                        className="h-11 w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                                        onClick={handleRemovePicture}
                                        disabled={updatingPic}
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        {t("removePhoto")}
                                    </Button>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* Profile Details */}
                    <section className="min-w-0 rounded-lg border border-border bg-card md:col-span-2">
                        <div className="border-b border-border px-3 py-2.5 sm:px-4">
                            <h2 className="text-sm font-medium">{t("infoCardTitle")}</h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">{t("infoCardDescription")}</p>
                        </div>

                        <div className="space-y-3 p-3 sm:p-4">
                            <Label htmlFor="profile-name">{t("nameLabel")}</Label>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <Input
                                    id="profile-name"
                                    value={nameForm}
                                    onChange={(e) => setNameForm(e.target.value)}
                                    placeholder={t("namePlaceholder")}
                                    className="h-11 flex-1 sm:h-10"
                                />
                                <Button
                                    className="h-11 sm:h-10 sm:w-auto"
                                    onClick={handleUpdateName}
                                    disabled={updatingName || nameForm === profile?.name}
                                >
                                    {updatingName ? <Loader2 className="h-4 w-4 animate-spin" /> : tCommon("save")}
                                </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">{t("nameHint")}</p>
                        </div>

                        <div className="space-y-3 border-t border-border p-3 sm:p-4">
                            <div className="flex items-baseline justify-between gap-2">
                                <Label htmlFor="profile-about">{t("aboutLabel")}</Label>
                                <span className="text-xs text-muted-foreground tnum">{t("aboutCharCount", { count: statusForm.length })}</span>
                            </div>
                            <Textarea
                                id="profile-about"
                                value={statusForm}
                                onChange={(e) => setStatusForm(e.target.value)}
                                placeholder={t("aboutPlaceholder")}
                                className="h-24 resize-none"
                                maxLength={139}
                            />
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs text-muted-foreground">{t("aboutHint")}</p>
                                <Button
                                    className="h-11 sm:h-10 sm:w-auto"
                                    onClick={handleUpdateStatus}
                                    disabled={updatingStatus || statusForm === profile?.status}
                                >
                                    {updatingStatus ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                                    {t("updateAbout")}
                                </Button>
                            </div>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
