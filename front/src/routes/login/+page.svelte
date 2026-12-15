<!-- Keep login and password recovery accessible before private layout auth checks. -->
<script lang="ts">
    import en from "$lib/locales/en.json";

    let { data, form } = $props();
    let email = $state("");
    let remember = $state(false);
    let forgotNotice = $state(false);
    $effect(() => {
        email = data.email;
        remember = data.remembered;
    });
</script>

<svelte:head>
    <title>Login — ActiveSeed ChatFAQ</title>
</svelte:head>

<main class="login-page">
    {#if forgotNotice}<p role="alert" class="notice">{en.contactadmin}</p>{/if}
    <div class="login-wrapper">
        <div class="chatfaq-logo-wrapper">
            <svg width="40" height="37" viewBox="0 0 40 37" fill="none" aria-hidden="true">
                <path d="M17.8622 27.3772C12.5664 27.3772 8.25856 23.0834 8.25856 17.8049C8.25856 12.5264 12.5664 8.23261 17.8622 8.23261V0C8.01286 0 0 7.98669 0 17.8039C0 27.6211 8.01286 35.6078 17.8622 35.6078V27.3762V27.3772Z" fill="#463075" />
                <path d="M40.0004 36.2825H28.7822L16.7588 16.4619H27.978L40.0004 36.2825Z" fill="#CE0578" />
            </svg>
        </div>
        <h1 class="login-title">{en.welcometochatfaq}</h1>
        <p class="login-subtitle">{en.pleaseenteryourdetails}</p>
        <form class="login-form" method="POST">
            <label for="email">{en.email}</label>
            <input id="email" name="email" type="email" autocomplete="username" placeholder={en.enteryouremail} required bind:value={email} />
            <label for="password" class="password">{en.password}</label>
            <input id="password" name="password" type="password" autocomplete="current-password" placeholder={en.enteryourpassword} required />
            {#if form?.error}<p role="alert" class="error">{form.error}</p>{/if}
            <div class="remember-row">
                <label class="remember">
                    <input name="remember" type="checkbox" bind:checked={remember} />
                    {en.rememberme}
                </label>
                <button class="forgot" type="button" onclick={() => (forgotNotice = true)}>Forgot password?</button>
            </div>
            <button data-testid="login" type="submit">{en.login}</button>
        </form>
    </div>
</main>

<style>
    .login-page {
        position: fixed;
        inset: 0;
        background: #f2f0f7;
    }

    .login-wrapper {
        width: min(330px, calc(100% - 32px));
        margin: min(20vh, 8rem) auto;
    }

    .chatfaq-logo-wrapper {
        display: flex;
        justify-content: center;
        margin-bottom: 60px;
    }

    .login-title {
        font-family: Montserrat, sans-serif;
        font-size: 24px;
        line-height: 30px;
        margin: 0;
    }

    .login-subtitle {
        font-size: 14px;
        margin: 8px 0 0;
    }

    .login-form {
        margin-top: 32px;
    }

    label {
        display: block;
        color: #463075;
        font-size: 14px;
        font-weight: 600;
    }

    .password {
        margin-top: 32px;
    }

    input[type="email"], input[type="password"] {
        display: block;
        width: 100%;
        height: 40px;
        margin-top: 8px;
        padding: 9px 16px;
        border: 1px solid #e7e8e9;
        border-radius: 10px;
        background: white;
        box-sizing: border-box;
        font: inherit;
    }

    .remember-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 16px;
    }

    .remember {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #80858d;
        font-weight: 400;
        cursor: pointer;
    }

    .remember input {
        width: 16px;
        height: 16px;
        margin: 0;
        accent-color: #463075;
    }

    .remember input:focus-visible {
        outline: 2px solid #463075;
        outline-offset: 3px;
    }

    .forgot {
        border: 0;
        background: transparent;
        color: #545a64;
        text-decoration: underline;
        cursor: pointer;
    }

    .login-form > button[type="submit"] {
        width: 100%;
        height: 36px;
        margin-top: 50px;
        border: 0;
        border-radius: 8px;
        background: #463075;
        color: white;
        cursor: pointer;
    }

    .error { color: #ce0578; }
    .notice { margin: 1rem; }
</style>
