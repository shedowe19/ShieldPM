import { useQueryClient } from "@tanstack/react-query";
import {
	Field,
	type FieldProps,
	Form,
	Formik,
	type FormikErrors,
	type FormikHelpers,
	type FormikTouched,
} from "formik";
import { AlertCircle, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createUser } from "src/api/backend";
import { LocalePicker } from "src/components/LocalePicker";
import { ThemeSwitcher } from "src/components/ThemeSwitcher";
import { Alert, AlertDescription, AlertTitle } from "src/components/ui/alert";
import { Button } from "src/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "src/components/ui/card";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { useAuthState } from "src/context";
import { intl, T } from "src/locale";
import { validateEmail, validateString } from "src/modules/Validations";

interface Payload {
	name: string;
	email: string;
	password: string;
	setupToken: string;
}

export default function Setup() {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const { login } = useAuthState();
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const onSubmit = async (values: Payload, { setSubmitting }: FormikHelpers<Payload>) => {
		setErrorMsg(null);

		// Set a nickname, which is the first word of the name
		const nickname = values.name.split(" ")[0];

		const { password, setupToken, ...payload } = {
			...values,
			...{
				nickname,
				auth: {
					type: "password",
					secret: values.password,
				},
			},
		};

		try {
			const user = await createUser(payload, true, setupToken);
			if (user?.id) {
				try {
					if (mounted.current) await login(user.email, password);
				} catch (err) {
					if (err instanceof Error) setErrorMsg(err.message);
				} finally {
					// Creation completed even when automatic login fails: leave the setup route.
					await queryClient.refetchQueries({ queryKey: ["health"] });
					navigate("/", { replace: true });
				}
			} else {
				setErrorMsg("error.cannot-create-user");
			}
		} catch (err) {
			if (err instanceof Error) setErrorMsg(err.message);
		}
		setSubmitting(false);
	};

	return (
		<main className="flex min-h-screen flex-col items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-background">
			<div className="absolute top-4 right-4 flex gap-2">
				<LocalePicker />
				<ThemeSwitcher />
			</div>

			<div className="w-full max-w-md space-y-8">
				<div className="flex justify-center">
					<img
						className="h-12 w-auto dark:invert"
						src="/images/logo-text-horizontal-grey.png"
						alt="ShieldPM"
					/>
				</div>

				<Card>
					<CardHeader className="text-center">
						<CardTitle as="h1" className="text-2xl">
							<T id="setup.title" />
						</CardTitle>
						<CardDescription>
							<T id="setup.preamble" />
						</CardDescription>
					</CardHeader>
					<CardContent>
						{errorMsg && (
							<Alert variant="destructive" className="mb-6">
								<AlertCircle className="h-4 w-4" />
								<AlertTitle>
									<T id="error.title" />
								</AlertTitle>
								<AlertDescription>
									<T id={errorMsg} />
								</AlertDescription>
							</Alert>
						)}

						<Formik
							initialValues={{
								name: "",
								email: "",
								password: "",
								setupToken: "",
							}}
							onSubmit={onSubmit}
						>
							{({
								isSubmitting,
								errors,
								touched,
							}: FormikHelpers<Payload> & {
								isSubmitting: boolean;
								errors: FormikErrors<Payload>;
								touched: FormikTouched<Payload>;
							}) => (
								<Form className="space-y-4" noValidate>
									<div className="space-y-2">
										<Label htmlFor="name">
											<T id="user.full-name" />
										</Label>
										<Field name="name" validate={validateString(1, 50)}>
											{({ field }: FieldProps) => (
												<Input
													{...field}
													id="name"
													required
													aria-invalid={Boolean(errors.name && touched.name)}
													aria-describedby={
														errors.name && touched.name ? "name-error" : undefined
													}
													placeholder={intl.formatMessage({ id: "user.full-name" })}
													className={errors.name && touched.name ? "border-destructive" : ""}
												/>
											)}
										</Field>
										{errors.name && touched.name && (
											<p id="name-error" role="alert" className="text-sm text-destructive">
												{errors.name}
											</p>
										)}
									</div>

									<div className="space-y-2">
										<Label htmlFor="email">
											<T id="email-address" />
										</Label>
										<Field name="email" validate={validateEmail()}>
											{({ field }: FieldProps) => (
												<Input
													{...field}
													id="email"
													type="email"
													required
													aria-invalid={Boolean(errors.email && touched.email)}
													aria-describedby={
														errors.email && touched.email ? "email-error" : undefined
													}
													placeholder={intl.formatMessage({ id: "email-address" })}
													className={
														errors.email && touched.email ? "border-destructive" : ""
													}
												/>
											)}
										</Field>
										{errors.email && touched.email && (
											<p id="email-error" role="alert" className="text-sm text-destructive">
												{errors.email}
											</p>
										)}
									</div>

									<div className="space-y-2">
										<Label htmlFor="setupToken">
											<T id="setup.token.label" />
										</Label>
										<Field name="setupToken" validate={validateString(1, 512)}>
											{({ field }: FieldProps) => (
												<Input
													{...field}
													id="setupToken"
													type="password"
													required
													autoComplete="off"
													aria-invalid={Boolean(errors.setupToken && touched.setupToken)}
													aria-describedby={
														errors.setupToken && touched.setupToken
															? "setup-token-hint setup-token-error"
															: "setup-token-hint"
													}
													placeholder={intl.formatMessage({ id: "setup.token.placeholder" })}
													className={
														errors.setupToken && touched.setupToken
															? "border-destructive"
															: ""
													}
												/>
											)}
										</Field>
										<p id="setup-token-hint" className="text-xs text-muted-foreground">
											<T id="setup.token.hint" />
										</p>
										{errors.setupToken && touched.setupToken && (
											<p id="setup-token-error" role="alert" className="text-sm text-destructive">
												{errors.setupToken}
											</p>
										)}
									</div>

									<div className="space-y-2">
										<Label htmlFor="password">
											<T id="user.new-password" />
										</Label>
										<Field name="password" validate={validateString(8, 72)}>
											{({ field }: FieldProps) => (
												<Input
													{...field}
													id="password"
													type="password"
													required
													autoComplete="new-password"
													aria-invalid={Boolean(errors.password && touched.password)}
													aria-describedby={
														errors.password && touched.password
															? "new-password-error"
															: undefined
													}
													placeholder={intl.formatMessage({ id: "user.new-password" })}
													className={
														errors.password && touched.password ? "border-destructive" : ""
													}
												/>
											)}
										</Field>
										{errors.password && touched.password && (
											<p
												id="new-password-error"
												role="alert"
												className="text-sm text-destructive"
											>
												{errors.password}
											</p>
										)}
									</div>

									<Button type="submit" className="w-full" disabled={isSubmitting}>
										{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
										<T id="save" />
									</Button>
								</Form>
							)}
						</Formik>
					</CardContent>
				</Card>
			</div>
		</main>
	);
}
