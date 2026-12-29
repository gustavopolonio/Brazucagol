"""The places, the cameras and the flights of the free kick, for the scripts that build and check it.

README-freekick.md explains the choices. The game reads the same numbers from its files: the places and the cameras from
freekick-scene.glb, and the flights from the kicks of freekick-animations.glb.

Axes and unit of the frontend (components/penalty/penaltyField.ts): meters, the origin is the penalty spot, the goal is towards
-Z and +X is the right of the kicker. Nothing of the penalty scene moves: the ball only starts farther from the goal.
"""
BALL_RADIUS = 0.13
GOAL_LINE_Z = -11.0
BALL_SPOT = (0.0, BALL_RADIUS, 7.0)  # 18 m from the goal line, in the middle, between the penalty area (16.5 m) and its arc
KICKER_PLACE = (-1.15, 0.0, 9.95)  # where a right-footed kicker starts; it is the place of his group with both feet
GOALKEEPER_PLACE = (0.0, 0.0, -10.6)  # as in the penalty

WALL_DISTANCE = 9.15  # from the ball, as in the rules
WALL_SPACING = 0.62  # between two neighbours
# From the left of the kicker to his right: what each one plays when the ball is kicked, and how much later than the others.
WALL_PLAYERS = (("wall_jump", 0.05), ("wall_jump", 0.0), ("wall_flinch", 0.0), ("wall_jump", 0.10))
WALL_PLACES = tuple(((index - (len(WALL_PLAYERS) - 1) / 2) * WALL_SPACING, 0.0, BALL_SPOT[2] - WALL_DISTANCE) for index in range(len(WALL_PLAYERS)))

# How a right-footed kicker sends the ball to each side. Every ball curls to his left, as with the inside of the right foot: to the
# left and to the center over the wall, to the right around it. A left-footed kicker does the mirror of the other side.
#   ballCurve    how far it leaves the straight line in the middle of the flight, sideways (+ is to the right) and upwards
#   goalPoint    where it crosses the goal line when it is a goal: from there it goes on to the middle of a moving part of the net
#   missedPoint  where it crosses that line when he misses
FLIGHT_SECONDS = 0.9
FLIGHTS = {
    "left": {"ballCurve": (0.55, 1.85), "goalPoint": (-2.50, 1.62), "missedPoint": (-4.60, 2.10)},
    "center": {"ballCurve": (0.15, 1.90), "goalPoint": (0.05, 1.70), "missedPoint": (0.30, 3.40)},
    "right": {"ballCurve": (0.50, 0.90), "goalPoint": (2.80, 1.35), "missedPoint": (4.50, 1.70)},
}

# For a right-footed kicker, like CAMERA_SIDES of penaltyFraming.ts: with a left-footed one every x changes its sign.
CAMERAS = {
    "portrait": {"position": (-0.2, 5.2, 22.0), "target": (-0.05, 0.0, 3.2), "fieldOfView": 33},
    "landscape": {"position": (1.4, 5.4, 24.0), "target": (0.0, 0.0, 3.0), "fieldOfView": 25},
}
