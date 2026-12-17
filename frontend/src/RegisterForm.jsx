import { useState } from 'react';
import AuthLayout from './AuthLayout'

const initialForm = {
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'parent'
}

function RegisterForm({ onLogin }) {
    const [form, setForm] = useState(initialForm)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    function handleChange(event) {
        const { name, value } = event.target
        setForm ((previous) => ({
            ...previous,
            [name]: value
        }))
    }

    async function handleSubmit(event) {
        event.preventDefault()

        if (isSubmitting) return

        setError('')
        setSuccess('')

        if (form.password !== form.confirmPassword) {
            setError('Passwords do not match')
            return
        }

        setIsSubmitting(true)
        
        try {
            const response = await fetch('/api/auth/register', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ 
                    first_name: form.first_name,
                    last_name: form.last_name,
                    email: form.email,
                    password: form.password,
                    role: form.role
                }),
        })

        const  data = await response.json()

        if (!response.ok) {
            setError(data.error || 'Registration Failed')
            return
        }

        setSuccess('Account created successfully! You can now log in.')
        setForm( {...initialForm})
    } catch {
        setError('Could not complete registration. Please try again later.')
    } finally {
        setIsSubmitting(false)
    }
}

    return (
        <AuthLayout
            title="Sign Up"
            description="Bring family, school, and experts together in a safe environment to share your child’s development. Get personalized suggestions with AI and easily track their progress."
        >
            <form className="auth-signup" onSubmit={handleSubmit} aria-busy={isSubmitting}>
                <fieldset disabled={isSubmitting} aria-label="Account details">
                    <div className="auth-pair">
                        <label>
                            First Name
                            <input name="first_name" placeholder="Enter your first name"
                                value={form.first_name} onChange={handleChange} autoComplete="given-name" required />
                        </label>
                        <label>
                            Last Name
                            <input name="last_name" placeholder="Enter your last name"
                                value={form.last_name} onChange={handleChange} autoComplete="family-name" required />
                        </label>
                    </div>
                    <label>
                        Email
                        <input type="email" name="email" placeholder="name@example.com"
                            value={form.email} onChange={handleChange} autoComplete="email" required />
                    </label>
                    <div className="auth-pair">
                        <label>
                            Password
                            <input type="password" name="password" placeholder="Create a password"
                                value={form.password} onChange={handleChange} autoComplete="new-password" required />
                        </label>
                        <label>
                            Confirm Password
                            <input type="password" name="confirmPassword" placeholder="Repeat your password"
                                value={form.confirmPassword} onChange={handleChange} autoComplete="new-password" required />
                        </label>
                    </div>
                    <label>
                        Account Role
                        <select name="role" value={form.role} onChange={handleChange}>
                            <option value="parent">Parent</option>
                            <option value="specialist">Specialist</option>
                        </select>
                    </label>
                    <button type="submit">
                        {isSubmitting ? 'Creating account...' : 'Sign Up'}
                    </button>
                </fieldset>
                {error && <p role="alert">{error}</p>}
                {success && <p role="status">{success}</p>}
            </form>
            {onLogin && (
                <p className="auth-switch">
                    Already have an account?{' '}
                    <button type="button" onClick={onLogin} disabled={isSubmitting}>Sign in.</button>
                </p>
            )}
        </AuthLayout>
    )
}

export default RegisterForm
