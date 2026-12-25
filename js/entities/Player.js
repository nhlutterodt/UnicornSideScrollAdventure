import { Entity } from '../core/Entity.js';
import { Config } from '../Config.js';
import { AssetPipeline } from '../systems/AssetPipeline.js';
import { CollisionLayers } from '../utils/PhysicsUtils.js';
import { eventManager } from '../systems/EventManager.js';
import { logger, VerbosityLevel } from '../utils/Logger.js';
import { SpriteRenderer } from '../core/SpriteRenderer.js';
import { assetManager } from '../systems/AssetManager.js';
import { InputBuffer } from '../systems/InputBuffer.js';
import { AbilityInventory } from '../systems/AbilityInventory.js';
import { PhysicsModifiers } from '../systems/PhysicsModifiers.js';

/**
 * PLAYER.js
 * The Unicorn! Handles physics and jumping.
 */
export class Player extends Entity {
    constructor(outfit = null) {
        super(80, 0, 50, 50, 'player');
        this.vy = 0;
        this.isGrounded = false;
        this.previousY = this.y;
        this._platformSupport = null;
        this.rotation = 0;

        // Input forgiveness (coyote time + jump buffering)
        this.inputBuffer = new InputBuffer();
        this._pendingJumpCallback = null;

        // Collision Setup
        this.collisionLayer = CollisionLayers.PLAYER;
        this.collisionMask = CollisionLayers.OBSTACLE | CollisionLayers.PLATFORM | CollisionLayers.ITEM;
        this.collisionPadding = 10;
        
        this.renderLayer = 2; // Z_LAYERS.ENTITIES

        // Visual properties from asset pipeline
        this.outfit = outfit || { body: 'pink', mane: 'gold', accessory: 'none', trail: 'rainbow' };
        this.appearance = AssetPipeline.resolveUnicornColors(this.outfit);
        
        this.onGameOver = null; // Callback for Game class

        // Power-up System (held abilities live in their own system)
        this.abilityInventory = new AbilityInventory();

        // Health & Stats
        this.lives = 1;
        this.invincibleTimer = 0;
        this.invincibilitySource = null; // Item that granted invincibility (null for the post-hit grace period)

        // Physics Modifiers (stacking, timed - see PhysicsModifiers.js)
        this.physicsModifiers = new PhysicsModifiers();

        // Animation System
        this.sprite = new SpriteRenderer('player_sprite', 50, 50, {
            idle: { row: 0, frames: 1, speed: 1 },
            run: { row: 1, frames: 6, speed: 12 },
            jump: { row: 2, frames: 1, speed: 1 }
        });
    }

    update(dt, context) {
        const { config, logicalHeight, platforms } = context;
        const wasGrounded = this.isGrounded;
        this.previousY = this.y;
        this._platformSupport = null;

        // Update Abilities (Time-based constraints)
        this.abilityInventory.update(dt);

        // Update Item Timers
        if (this.invincibleTimer > 0) {
            this.invincibleTimer -= dt;
            if (this.invincibleTimer <= 0) this.invincibilitySource = null;
        }

        this.physicsModifiers.update(dt);
        
        const oldY = this.y;
        
        if (!this.isGrounded) {
            const worldGravityMod = context.worldModifiers?.gravityMultiplier || 1.0;
            // Friction describes horizontal surface traction. The runner has no
            // player horizontal velocity, so it must not be misapplied as an
            // airborne gravity multiplier.
            const gravity = config.GRAVITY * this.physicsMod.gravityMultiplier * worldGravityMod;
            this.vy += gravity * dt;
            this.rotation = Math.min(Math.PI / 8, this.vy * 0.002);
        } else {
            this.rotation = 0;
            // Check if we walked off a platform or ground
            const groundY = logicalHeight - config.GROUND_HEIGHT - this.height;
            
            if (this.y < groundY - 5) { // If above ground
                let stillOnPlatform = false;
                if (platforms) {
                    for (const p of platforms) {
                        if (this.x < p.x + p.width && this.x + this.width > p.x && Math.abs(this.y + this.height - p.y) < 5) {
                            stillOnPlatform = true;
                            break;
                        }
                    }
                }
                if (!stillOnPlatform) {
                    this.isGrounded = false;
                }
            }
        }

        this.y += this.vy * dt;

        // Ground check (centralized)
        const currentGroundY = logicalHeight - config.GROUND_HEIGHT - this.height;
        if (this.y >= currentGroundY) {
            const bounciness = context.worldModifiers?.bounciness || 0;
            
            if (bounciness > 0.1 && Math.abs(this.vy) > 100) {
                this.y = currentGroundY - 2;
                this.vy = -this.vy * bounciness;
                this.isGrounded = false;
            } else {
                this.y = currentGroundY;
                this.vy = 0;
                this.isGrounded = true;
            }
        }

        // Coyote time: arm a grace window the instant the player leaves solid ground
        if (wasGrounded && !this.isGrounded) {
            this.inputBuffer.buffer('coyote', config.INPUT_TIMING.JUMP_COYOTE_MS / 1000);
        }

        this.inputBuffer.update(dt);

        // Jump buffering: fire a queued jump the instant we land
        if (this.isGrounded && this.inputBuffer.isBuffered('jumpRequest')) {
            this.inputBuffer.consume('jumpRequest');
            this._executeJump(config, this._pendingJumpCallback);
            this._pendingJumpCallback = null;
        }

        // --- Animation State Machine ---
        if (!this.isGrounded) {
            this.sprite.setState('jump');
        } else if (context.gameSpeed > 0) {
            this.sprite.setState('run');
        } else {
            this.sprite.setState('idle');
        }
        
        this.sprite.update(dt);
    }

    onCollision(other, particles, context) {
        // Every hazard hurts (obstacles, ice spikes, lava geysers, neon barriers,
        // breakable blocks), not only the 'obstacle' type. A hazard flung away by
        // a roar is debris and no longer does.
        const isHazard = (other.collisionLayer & CollisionLayers.OBSTACLE) !== 0 && !other.isFlung;
        if (isHazard) {
            if (this.invincibleTimer > 0) {
                // Charging through a breakable block while invincible smashes it
                if (typeof other.smash === 'function') other.smash('charge');
                logger.game(VerbosityLevel.HIGH, 'Player', '🛡️ Invincible - obstacle ignored');
                return;
            }

            this.lives--;
            logger.game(VerbosityLevel.MEDIUM, 'Player', '💔 HIT OBSTACLE', {
                livesRemaining: this.lives,
                position: { x: Math.round(this.x), y: Math.round(this.y) }
            });
            eventManager.emit('LIFE_CHANGED', { player: this, lives: this.lives, delta: -1 });
            
            if (this.lives <= 0) {
                logger.game(VerbosityLevel.LOW, 'Player', '☠️ DEATH - No lives remaining');
                if (context?.feedback) context.feedback.triggerImpact('heavy');
                if (this.onGameOver) {
                    if (particles) particles.play('IMPACT_SPARK', { x: this.x + this.width, y: this.y + this.height / 2 });
                    this.onGameOver();
                }
            } else {
                // Flash or some feedback for losing a life but staying alive
                logger.game(VerbosityLevel.MEDIUM, 'Player', '💚 Invincibility granted (1.5s)');
                if (context?.feedback) context.feedback.triggerImpact('medium');
                if (particles) particles.play('IMPACT_SPARK', { x: this.x + this.width, y: this.y + this.height / 2 });
                this.invincibleTimer = 1.5; // Short grace period
                other.destroy(); // Remove the obstacle we hit
            }
        }

        if (other.entityType === 'platform') {
            // One-way platform logic: only land when the player's previous
            // bottom was above the surface and the current bottom crossed it.
            const previousBottom = this.previousY + this.height;
            const currentBottom = this.y + this.height;
            const crossedSurface = previousBottom <= other.y && currentBottom >= other.y;

            if (this.vy >= 0 && crossedSurface) {
                const bounciness = context?.worldModifiers?.bounciness || 0;

                // Choose the highest valid surface, independent of registry order.
                if (this._platformSupport && this._platformSupport.y <= other.y) return;
                this._platformSupport = other;
                
                logger.game(VerbosityLevel.HIGH, 'Player', '🟢 Landed on platform', { bounciness });
                
                if (bounciness > 0.1 && Math.abs(this.vy) > 100) {
                    this.y = other.y - this.height - 2;
                    this.vy = -this.vy * bounciness;
                    this.isGrounded = false;
                    logger.game(VerbosityLevel.HIGH, 'Player', '🔁 Platform bounce', { newVy: Math.round(this.vy) });
                } else {
                    this.y = other.y - this.height;
                    this.vy = 0;
                    this.isGrounded = true;
                }
            }
        }
    }

    // --- Physics Modifiers ---

    /** Combined effect of all active physics modifiers. */
    get physicsMod() {
        return this.physicsModifiers.combined;
    }

    /**
     * Add (or refresh) a timed physics modifier. Different sources stack.
     * @param {Object} modifier - { gravityMultiplier?, jumpMultiplier? }
     * @param {number} duration - Seconds
     * @param {string} [sourceId='physics'] - Source id (item id); same id refreshes
     * @param {Object} [meta] - HUD display info ({ icon, name })
     */
    applyPhysicsModifier(modifier, duration, sourceId = 'physics', meta = {}) {
        this.physicsModifiers.add(sourceId, modifier, duration, meta);
    }

    /** Remove every physics modifier. */
    clearPhysicsModifiers() {
        this.physicsModifiers.clear();
    }

    // --- Abilities (delegated to AbilityInventory) ---

    /** Held abilities. Assignable for backward compatibility with test pages. */
    get abilities() {
        return this.abilityInventory.abilities;
    }

    set abilities(list) {
        this.abilityInventory.abilities = list;
    }

    get currentAbilityIndex() {
        return this.abilityInventory.currentIndex;
    }

    set currentAbilityIndex(index) {
        this.abilityInventory.currentIndex = index;
    }

    get currentAbility() {
        return this.abilityInventory.current;
    }

    addAbility(abilityData) {
        this.abilityInventory.add(abilityData);
    }

    cycleAbility(direction) {
        this.abilityInventory.cycle(direction);
    }

    useAbility(effectSystem, context) {
        this.abilityInventory.use(this, effectSystem, context);
    }

    /**
     * Requests a jump. Fires immediately if grounded or still within the coyote
     * grace window after leaving ground/a platform; otherwise buffers the request
     * so it fires the instant the player next lands (jump buffering).
     */
    jump(config, onJump) {
        const canJumpNow = this.isGrounded || this.inputBuffer.isBuffered('coyote');

        if (canJumpNow) {
            this.inputBuffer.consume('coyote');
            this._executeJump(config, onJump);
        } else {
            this.inputBuffer.buffer('jumpRequest', config.INPUT_TIMING.JUMP_BUFFER_MS / 1000);
            this._pendingJumpCallback = onJump;
        }
    }

    /**
     * Applies the actual jump impulse. Only called once a jump has been
     * confirmed valid (grounded, coyote window, or buffered on landing).
     */
    _executeJump(config, onJump) {
        this.vy = config.JUMP_FORCE * this.physicsMod.jumpMultiplier;
        this.isGrounded = false;

        logger.game(VerbosityLevel.MEDIUM, 'Player', '⬆️ JUMP', {
            jumpForce: config.JUMP_FORCE,
            multiplier: this.physicsMod.jumpMultiplier,
            position: { x: Math.round(this.x), y: Math.round(this.y) }
        });

        // Pass color info for particles
        const particleColor = this.appearance.trail.colors[0];
        if (onJump) onJump(this.x + 10, this.y + this.height, particleColor);
        eventManager.emit('PLAYER_JUMP', { player: this });
    }

    draw(ctx) {
        const image = assetManager.getImage(this.sprite.imageKey);

        if (image) {
            // New Sprite Rendering Pipeline
            // If sprite sheet is loaded, defer rendering to SpriteRenderer
            ctx.save();
            
            // Draw Invincibility Glow
            if (this.invincibleTimer > 0) {
                ctx.translate(this.x + this.width / 2, this.y + this.height / 2);
                ctx.rotate(this.rotation);
                ctx.strokeStyle = `hsla(${Date.now() % 360}, 100%, 50%, 0.5)`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(0, 0, 35, 0, Math.PI * 2);
                ctx.stroke();
                // Reset translation for sprite draw
                ctx.rotate(-this.rotation);
                ctx.translate(-(this.x + this.width / 2), -(this.y + this.height / 2));
            }

            this.sprite.draw(ctx, this.x, this.y, this.width, this.height, this.rotation);
            ctx.restore();

        } else {
            // Primitive Canvas Drawing Fallback
            ctx.save();
            ctx.translate(this.x + this.width / 2, this.y + this.height / 2);
            ctx.rotate(this.rotation);

            // Draw shadow
            ctx.fillStyle = 'rgba(0,0,0,0.1)';
            ctx.beginPath();
            ctx.ellipse(0, 25, 20, 5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Draw Body (simplified unicorn shape)
            ctx.fillStyle = this.appearance.body;
            
            // Main Body
            ctx.beginPath();
            ctx.roundRect(-20, -15, 35, 25, 10);
            ctx.fill();

            // Head/Neck
            ctx.beginPath();
            ctx.moveTo(5, -10);
            ctx.lineTo(15, -30);
            ctx.lineTo(25, -25);
            ctx.lineTo(15, 0);
            ctx.closePath();
            ctx.fill();

            // Mane
            ctx.fillStyle = this.appearance.mane;
            ctx.beginPath();
            ctx.arc(8, -25, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(4, -15, 5, 0, Math.PI * 2);
            ctx.fill();

            // Tail
            ctx.beginPath();
            ctx.arc(-22, 0, 8, 0, Math.PI * 2);
            ctx.fill();

            // Horn
            ctx.fillStyle = '#ffd700'; // Gold horn
            ctx.beginPath();
            ctx.moveTo(18, -30);
            ctx.lineTo(25, -45);
            ctx.lineTo(22, -28);
            ctx.fill();

            // Eye
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.arc(20, -25, 2, 0, Math.PI * 2);
            ctx.fill();

            // Accessory
            if (this.appearance.accessory) {
                ctx.font = '20px serif';
                ctx.fillText(this.appearance.accessory, 15, -40);
            }

            // Draw Invincibility Glow
            if (this.invincibleTimer > 0) {
                ctx.strokeStyle = `hsla(${Date.now() % 360}, 100%, 50%, 0.5)`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(0, 0, 35, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.restore();
        }
    }
}
