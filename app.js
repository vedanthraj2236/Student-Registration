// ======================================
// HELPER FUNCTIONS
// ======================================

function setStatus(el, text, type = "error") {
    if (!el) return;
    el.textContent = text;
    el.classList.remove("success", "info");
    if (type === "success") el.classList.add("success");
    if (type === "info") el.classList.add("info");
}

function getClient() {
    if (typeof supabaseClient === "undefined" || !supabaseClient) {
        throw new Error("Supabase client is not initialized. Check supabase.js and your internet connection.");
    }
    return supabaseClient;
}

function setupPasswordToggle(toggleBtnId, inputId) {
    const btn = document.getElementById(toggleBtnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;

    btn.addEventListener("click", () => {
        const isPassword = input.type === "password";
        input.type = isPassword ? "text" : "password";
        btn.textContent = isPassword ? "Hide" : "Show";
    });
}

setupPasswordToggle("toggleRegPass", "password");
setupPasswordToggle("toggleLoginPass", "loginPassword");

// Interactive course card selection (works on both register.html and dashboard.html)
function selectCourseCard(courseValue) {
    const cards = document.querySelectorAll(".course-option");
    cards.forEach((card) => {
        const radio = card.querySelector('input[type="radio"]');
        const isMatch = card.dataset.course === courseValue;
        card.classList.toggle("selected", isMatch);
        if (radio) {
            radio.checked = isMatch;
        }
    });
}

document.querySelectorAll(".course-option").forEach((card) => {
    card.addEventListener("click", () => {
        selectCourseCard(card.dataset.course);
    });
});

// Password strength meter on register.html
const regPasswordInput = document.getElementById("password");
const strengthFill = document.getElementById("strengthFill");
const strengthText = document.getElementById("strengthText");

if (regPasswordInput && strengthFill && strengthText) {
    regPasswordInput.addEventListener("input", () => {
        const val = regPasswordInput.value;
        let score = 0;
        if (val.length >= 6) score++;
        if (val.length >= 10) score++;
        if (/[A-Z]/.test(val) && /[0-9]/.test(val)) score++;
        if (/[^A-Za-z0-9]/.test(val)) score++;

        const levels = [
            { width: "0%", color: "#e2e8f0", label: "Enter at least 6 characters" },
            { width: "30%", color: "#ef4444", label: "Weak (add numbers or uppercase)" },
            { width: "60%", color: "#f59e0b", label: "Fair (good to go)" },
            { width: "85%", color: "#06b6d4", label: "Strong password" },
            { width: "100%", color: "#10b981", label: "Very strong password" }
        ];

        const lvl = val.length === 0 ? levels[0] : levels[Math.min(score, 4)];
        strengthFill.style.width = lvl.width;
        strengthFill.style.backgroundColor = lvl.color;
        strengthText.textContent = "Password strength: " + lvl.label;
    });
}


// ======================================
// 1. DIRECT STUDENT REGISTRATION (SAVES TO DB & LOGS IN IMMEDIATELY)
// ======================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const message = document.getElementById("message");
        const button = document.getElementById("registerBtn");

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const fullName = document.getElementById("full_name").value.trim();
        const phone = document.getElementById("phone").value.trim();
        const dob = document.getElementById("dob").value || null;
        const gender = document.getElementById("gender").value;
        const semester = document.getElementById("semester").value;
        const address = document.getElementById("address").value.trim();
        const selectedCourseInput = document.querySelector('input[name="course"]:checked');
        const course = selectedCourseInput ? selectedCourseInput.value : "";

        setStatus(message, "");

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setStatus(message, "Please enter a valid email address.", "error");
            return;
        }

        if (password.length < 6) {
            setStatus(message, "Password must be at least 6 characters long.", "error");
            return;
        }

        if (fullName.length < 2) {
            setStatus(message, "Please enter your full name (at least 2 characters).", "error");
            return;
        }

        if (!/^[0-9]{10,15}$/.test(phone)) {
            setStatus(message, "Phone number must contain 10 to 15 digits.", "error");
            return;
        }

        if (!course) {
            setStatus(message, "Please select your academic course.", "error");
            return;
        }

        button.disabled = true;
        setStatus(message, "Saving your registration directly to database...", "info");

        try {
            const client = getClient();

            // Sign up with full student metadata so the DB trigger populates public.students immediately
            const { data, error } = await client.auth.signUp({
                email: email,
                password: password,
                options: {
                    data: {
                        full_name: fullName,
                        phone: phone,
                        dob: dob || "",
                        gender: gender,
                        semester: semester,
                        address: address,
                        course: course
                    }
                }
            });

            if (error) {
                throw error;
            }

            let activeSession = data ? data.session : null;
            let activeUser = data ? data.user : null;

            // If signUp didn't return an immediate session, sign in directly (works immediately with schema.sql auto-confirm trigger)
            if (!activeSession) {
                const { data: loginData, error: loginError } = await client.auth.signInWithPassword({
                    email: email,
                    password: password
                });

                if (loginError) {
                    throw new Error(
                        loginError.message +
                        " — Make sure you ran schema.sql in Supabase SQL Editor (or turned off 'Confirm email' in Authentication > Providers > Email)."
                    );
                }

                activeSession = loginData.session;
                activeUser = loginData.user;
            }

            // Directly upsert into public.students table to guarantee all fields are saved
            if (activeUser) {
                const { error: upsertError } = await client
                    .from("students")
                    .upsert({
                        id: activeUser.id,
                        email: email,
                        full_name: fullName,
                        phone: phone,
                        dob: dob,
                        gender: gender,
                        semester: semester,
                        address: address,
                        course: course,
                        updated_at: new Date().toISOString()
                    }, { onConflict: "id" });

                if (upsertError) {
                    throw upsertError;
                }
            }

            setStatus(message, "✅ Registered & saved to database! Opening your dashboard...", "success");
            window.location.href = "dashboard.html";

        } catch (err) {
            setStatus(message, err.message || "Registration failed. Please try again.", "error");
        } finally {
            button.disabled = false;
        }
    });
}


// ======================================
// 2. STUDENT LOGIN
// ======================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const message = document.getElementById("message");
        const button = document.getElementById("loginBtn");

        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;

        setStatus(message, "");

        if (!email || !password) {
            setStatus(message, "Please enter both your email and password.", "error");
            return;
        }

        button.disabled = true;
        setStatus(message, "Signing you in...", "info");

        try {
            const client = getClient();

            const { error } = await client.auth.signInWithPassword({
                email: email,
                password: password
            });

            if (error) {
                throw error;
            }

            setStatus(message, "Login successful! Opening your dashboard...", "success");
            window.location.href = "dashboard.html";

        } catch (err) {
            setStatus(message, err.message || "Invalid email or password.", "error");
        } finally {
            button.disabled = false;
        }
    });
}


// ======================================
// 3. DASHBOARD: LOAD, UPDATE & DISPLAY STUDENT RECORD
// ======================================

function renderStudentRecord(user, record) {
    const meta = user.user_metadata || {};
    const fullName = (record && record.full_name) || meta.full_name || "";
    const email = (record && record.email) || user.email || "";
    const phone = (record && record.phone) || meta.phone || "";
    const course = (record && record.course) || meta.course || "";
    const semester = (record && record.semester) || meta.semester || "1st Semester";
    const dob = (record && record.dob) || meta.dob || "";
    const gender = (record && record.gender) || meta.gender || "";
    const address = (record && record.address) || meta.address || "";
    const createdAt = (record && record.created_at) || user.created_at;

    // Populate edit form inputs
    const nameInput = document.getElementById("full_name");
    const phoneInput = document.getElementById("phone");
    const dobInput = document.getElementById("dob");
    const genderInput = document.getElementById("gender");
    const semesterInput = document.getElementById("semester");
    const addressInput = document.getElementById("address");

    if (nameInput) nameInput.value = fullName;
    if (phoneInput) phoneInput.value = phone;
    if (dobInput) dobInput.value = dob;
    if (genderInput) genderInput.value = gender;
    if (semesterInput) semesterInput.value = semester;
    if (addressInput) addressInput.value = address;
    if (course) selectCourseCard(course);

    // Populate live ID Card & Record Display
    const displayName = fullName || email.split("@")[0] || "Student";
    document.getElementById("avatarInitial").textContent = displayName.charAt(0).toUpperCase();
    document.getElementById("displayName").textContent = displayName;
    document.getElementById("displayCourseBadge").textContent = course || "No Course Selected";

    document.getElementById("studentEmail").textContent = email || "-";
    document.getElementById("studentPhone").textContent = phone || "Not added yet";
    document.getElementById("studentCourse").textContent = course || "Not selected yet";
    document.getElementById("studentSemester").textContent = semester || "-";
    document.getElementById("studentDob").textContent = dob || "Not added yet";
    document.getElementById("studentGender").textContent = gender || "Not added yet";
    document.getElementById("studentAddress").textContent = address || "Not added yet";
    document.getElementById("createdAt").textContent = createdAt
        ? new Date(createdAt).toLocaleDateString()
        : new Date().toLocaleDateString();
}

let currentUser = null;

async function loadDashboard() {
    const message = document.getElementById("message");
    const details = document.getElementById("studentDetails");

    try {
        const client = getClient();

        const { data: authData, error: authError } = await client.auth.getUser();

        if (authError || !authData || !authData.user) {
            window.location.href = "login.html";
            return;
        }

        currentUser = authData.user;

        const { data: studentRow, error: fetchError } = await client
            .from("students")
            .select("*")
            .eq("id", currentUser.id)
            .maybeSingle();

        if (fetchError) {
            throw fetchError;
        }

        renderStudentRecord(currentUser, studentRow);
        setStatus(message, "✅ Student record loaded directly from Supabase database.", "success");
        details.hidden = false;

    } catch (err) {
        setStatus(
            message,
            "Unable to load dashboard: " + (err.message || "Check your Supabase table and RLS policies."),
            "error"
        );
    }
}

const profileForm = document.getElementById("profileForm");

if (profileForm) {
    profileForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const message = document.getElementById("message");
        const saveBtn = document.getElementById("saveProfileBtn");

        const fullName = document.getElementById("full_name").value.trim();
        const phone = document.getElementById("phone").value.trim();
        const dob = document.getElementById("dob").value || null;
        const gender = document.getElementById("gender").value;
        const semester = document.getElementById("semester").value;
        const address = document.getElementById("address").value.trim();
        const selectedCourseInput = document.querySelector('input[name="course"]:checked');
        const course = selectedCourseInput ? selectedCourseInput.value : "";

        if (fullName.length < 2) {
            setStatus(message, "Please enter your full name (at least 2 characters).", "error");
            return;
        }

        if (!/^[0-9]{10,15}$/.test(phone)) {
            setStatus(message, "Phone number must contain 10 to 15 digits.", "error");
            return;
        }

        if (!course) {
            setStatus(message, "Please click a course card to select your course.", "error");
            return;
        }

        saveBtn.disabled = true;
        setStatus(message, "Updating your student record in Supabase...", "info");

        try {
            const client = getClient();

            if (!currentUser) {
                const { data } = await client.auth.getUser();
                currentUser = data.user;
            }

            const payload = {
                id: currentUser.id,
                email: currentUser.email,
                full_name: fullName,
                phone: phone,
                dob: dob,
                gender: gender,
                semester: semester,
                address: address,
                course: course,
                updated_at: new Date().toISOString()
            };

            const { data: savedRow, error } = await client
                .from("students")
                .upsert(payload, { onConflict: "id" })
                .select()
                .single();

            if (error) {
                throw error;
            }

            renderStudentRecord(currentUser, savedRow);
            setStatus(message, "✅ Student record updated in database!", "success");

        } catch (err) {
            setStatus(message, "Update failed: " + (err.message || "Please try again."), "error");
        } finally {
            saveBtn.disabled = false;
        }
    });
}

if (document.getElementById("studentDetails")) {
    loadDashboard();
}


// ======================================
// 4. STUDENT LOGOUT
// ======================================

const logoutBtn = document.getElementById("logoutBtn");

if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        logoutBtn.disabled = true;
        try {
            const client = getClient();
            const { error } = await client.auth.signOut();
            if (error) throw error;
            window.location.href = "login.html";
        } catch (err) {
            alert("Logout failed: " + (err.message || "Try again."));
            logoutBtn.disabled = false;
        }
    });
}
