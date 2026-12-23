import { Link } from "react-router-dom";

export function NavBar() {
	return (
		<nav
			aria-label="Main"
			className="sticky top-0 z-50 border-b border-border/50 bg-background px-6 py-4 @container"
		>
			<div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
				<Link
					to="/"
					className="flex min-w-0 items-center gap-2 text-foreground transition-opacity hover:opacity-80"
				>
					<img src="/logo_square.png" alt="Threat Forge" className="h-6 w-6 shrink-0" />
					<span className="truncate text-lg font-semibold">Threat Forge</span>
				</Link>

				<div className="flex shrink-0 items-center gap-6">
					<Link
						to="/about"
						className="text-sm text-muted-foreground transition-colors hover:text-foreground @max-[21rem]:hidden"
					>
						About
					</Link>
					<Link
						to="/app"
						className="whitespace-nowrap rounded-md bg-tf-signal px-4 py-2 text-sm font-medium text-tf-zero transition-opacity hover:opacity-90"
					>
						Open editor
					</Link>
				</div>
			</div>
		</nav>
	);
}
